import { describe, expect, it } from "vitest";
import {
  allowRecommendations,
  answerQuestion,
  BRIEF_QUESTIONS,
  BRIEF_TOPICS,
  briefChoices,
  canGenerate,
  canRecommend,
  composeAnswer,
  confirmBrief,
  confirmForGeneration,
  KEY_TOPICS,
  keyFieldProgress,
  MAX_ANSWER_LENGTH,
  nextQuestion,
  remainingQuestions,
  skipQuestion,
  skipRemainingQuestions,
  startDiscovery,
  type BriefTopic,
  type ProductBrief,
} from "./discovery.js";
import { extractProduct } from "./product-extraction.js";

const URL = "https://www.boutique.example.tn/product/lampe-solaire";
const T0 = "2026-12-05T10:00:00.000Z";
const T1 = "2026-12-05T10:05:00.000Z";
const T2 = "2026-12-05T10:10:00.000Z";

const bootstrap = (product: object): string =>
  `<script id="storefront-bootstrap" type="application/json">${JSON.stringify({
    data: { store: { currency: "TND" }, products: [product] },
  })}</script>`;

const richPage = bootstrap({
  name: "Lampe solaire",
  urlSlug: "lampe-solaire",
  salePrice: 29,
  priceBeforeDiscount: 89,
  shippingFee: 7,
  inStock: true,
});

const start = (html = richPage): ProductBrief => startDiscovery(extractProduct(html, URL, T0), T0);
const entry = (brief: ProductBrief, topic: BriefTopic) => {
  const found = brief.entries.find((candidate) => candidate.topic === topic);
  if (!found) throw new Error(`thème absent : ${topic}`);
  return found;
};
const must = (result: ReturnType<typeof answerQuestion>): ProductBrief => {
  if (!result.ok) throw new Error(result.error);
  return result.brief;
};

describe("startDiscovery", () => {
  it("crée la version 1 avec une entrée par thème, dans l'ordre de priorité", () => {
    const brief = start();
    expect(brief.version).toBe(1);
    expect(brief.productUrl).toBe(URL);
    expect(brief.entries.map((item) => item.topic)).toEqual([...BRIEF_TOPICS]);
    expect(Object.keys(BRIEF_QUESTIONS).sort()).toEqual([...BRIEF_TOPICS].sort());
  });

  it("marque « confirmé par la page » ce que la page affiche, avec sa source", () => {
    const brief = start();
    expect(entry(brief, "product")).toMatchObject({
      origin: "page",
      answer: { value: "Lampe solaire", status: "fact", sources: [{ ref: URL, observedAt: T0 }] },
    });
    expect(entry(brief, "price").answer.value).toBe("29 TND");
    expect(entry(brief, "delivery").answer.value).toBe("Frais de livraison : 7 TND");
    expect(entry(brief, "stock").answer.value).toBe("En stock");
  });

  it("garde le prix barré comme une affirmation, pas un fait", () => {
    expect(entry(start(), "offer")).toMatchObject({
      origin: "page",
      answer: { value: "Prix barré affiché : 89 TND", status: "claim" },
    });
  });

  it("laisse inconnu tout ce que la page ne dit pas, sans rien déduire", () => {
    const brief = start();
    for (const topic of [
      "audience",
      "problem",
      "ingredients",
      "proof",
      "margin",
      "taboos",
    ] as const) {
      expect(entry(brief, topic)).toMatchObject({
        origin: "unknown",
        asked: false,
        answer: { value: null, status: "unknown", confidence: 0, sources: [] },
      });
    }
    expect(brief.state).toBe("needs_clarification");
  });
});

describe("questions", () => {
  it("pose une seule question à la fois, la plus prioritaire d'abord", () => {
    const brief = start();
    expect(nextQuestion(brief)?.topic).toBe("audience");
    expect(remainingQuestions(brief)).toBe(10);
  });

  it("demande d'abord le produit et le prix quand la page ne les donne pas", () => {
    const empty = start("<html></html>");
    expect(nextQuestion(empty)?.topic).toBe("product");
    const afterProduct = must(answerQuestion(empty, "product", "Savon noir", T1));
    expect(nextQuestion(afterProduct)?.topic).toBe("price");
  });

  it("enregistre la réponse telle quelle, comme affirmation du client, dans une nouvelle version", () => {
    const brief = start();
    const next = must(answerQuestion(brief, "audience", "  Femmes 25-40 ans, Grand Tunis  ", T1));
    expect(next.version).toBe(2);
    expect(next.updatedAt).toBe(T1);
    expect(entry(next, "audience")).toMatchObject({
      origin: "client",
      asked: true,
      answer: {
        value: "Femmes 25-40 ans, Grand Tunis",
        status: "claim",
        sources: [{ ref: "client", observedAt: T1 }],
        producedAt: T1,
      },
    });
    expect(nextQuestion(next)?.topic).toBe("problem");
    // La version précédente n'est pas modifiée.
    expect(entry(brief, "audience").origin).toBe("unknown");
    expect(brief.version).toBe(1);
  });

  it("« je ne sais pas » laisse le thème inconnu sans reposer la question", () => {
    const next = must(skipQuestion(start(), "audience", T1));
    expect(entry(next, "audience")).toMatchObject({ origin: "unknown", asked: true });
    expect(entry(next, "audience").answer.value).toBeNull();
    expect(nextQuestion(next)?.topic).toBe("problem");
    expect(next.version).toBe(2);
  });

  it("refuse une réponse vide, trop longue ou un thème inconnu", () => {
    const brief = start();
    expect(answerQuestion(brief, "audience", "   ", T1)).toEqual({
      ok: false,
      error: "empty_answer",
    });
    expect(answerQuestion(brief, "audience", "a".repeat(MAX_ANSWER_LENGTH + 1), T1)).toEqual({
      ok: false,
      error: "answer_too_long",
    });
    expect(answerQuestion(brief, "inconnu", "x", T1)).toEqual({
      ok: false,
      error: "unknown_topic",
    });
    expect(skipQuestion(brief, "__proto__", T1)).toEqual({ ok: false, error: "unknown_topic" });
  });

  it("permet au client de corriger une valeur lue sur la page", () => {
    const next = must(answerQuestion(start(), "price", "35 TND", T1));
    expect(entry(next, "price")).toMatchObject({
      origin: "client",
      answer: { value: "35 TND", status: "claim" },
    });
  });

  it("termine les questions d'un coup et passe à la confirmation", () => {
    const done = skipRemainingQuestions(start(), T1);
    expect(nextQuestion(done)).toBeNull();
    expect(remainingQuestions(done)).toBe(0);
    expect(done.state).toBe("ready_for_confirmation");
    expect(done.version).toBe(2);
    expect(skipRemainingQuestions(done, T2)).toBe(done);
  });
});

describe("confirmation et recommandations", () => {
  it("refuse la confirmation tant qu'une question est en attente", () => {
    expect(confirmBrief(start(), T1)).toEqual({ ok: false, error: "not_ready_for_confirmation" });
  });

  it("bloque les recommandations jusqu'à la confirmation du brief (AC-21)", () => {
    const brief = start();
    expect(canRecommend(brief)).toBe(false);
    expect(allowRecommendations(brief)).toEqual({ ok: false, error: "not_confirmed" });

    const ready = skipRemainingQuestions(brief, T1);
    expect(canRecommend(ready)).toBe(false);
    expect(allowRecommendations(ready)).toEqual({ ok: false, error: "not_confirmed" });

    const confirmed = must(confirmBrief(ready, T2));
    expect(confirmed).toMatchObject({
      state: "confirmed",
      version: 3,
      confirmedAt: T2,
      confirmedVersion: 3,
    });
    expect(canRecommend(confirmed)).toBe(false);

    const allowed = must(allowRecommendations(confirmed));
    expect(allowed.state).toBe("recommendations_allowed");
    expect(canRecommend(allowed)).toBe(true);
  });

  it("ne confirme pas deux fois", () => {
    const confirmed = must(confirmBrief(skipRemainingQuestions(start(), T1), T2));
    expect(confirmBrief(confirmed, T2)).toEqual({ ok: false, error: "not_ready_for_confirmation" });
  });

  it("une correction après confirmation annule celle-ci et rebloque les recommandations", () => {
    const confirmed = must(confirmBrief(skipRemainingQuestions(start(), T1), T1));
    const allowed = must(allowRecommendations(confirmed));
    const corrected = must(answerQuestion(allowed, "audience", "Hommes 30-50 ans", T2));
    expect(corrected).toMatchObject({
      state: "ready_for_confirmation",
      confirmedAt: null,
      confirmedVersion: null,
      version: allowed.version + 1,
    });
    expect(canRecommend(corrected)).toBe(false);
  });
});

describe("champs clés et « Générer vaut confirmation »", () => {
  const fillKeys = (brief: ProductBrief): ProductBrief =>
    keyFieldProgress(brief).missing.reduce(
      (current, topic) => must(answerQuestion(current, topic, `Réponse ${topic}`, T1)),
      brief,
    );

  it("compte les champs clés renseignés, quelle que soit leur origine", () => {
    const brief = start();
    // L'offre vient de la page (prix barré) : un champ clé sur cinq est déjà là.
    expect(keyFieldProgress(brief)).toEqual({
      done: 1,
      total: KEY_TOPICS.length,
      missing: ["audience", "problem", "differentiation", "taboos"],
    });
    const answered = must(answerQuestion(brief, "audience", "Familles avec jardin", T1));
    expect(keyFieldProgress(answered).done).toBe(2);
  });

  it("« je ne sais pas » ne compte pas comme un champ clé renseigné", () => {
    const skipped = must(skipQuestion(start(), "audience", T1));
    expect(keyFieldProgress(skipped).missing).toContain("audience");
    expect(canGenerate(skipRemainingQuestions(start(), T1))).toBe(false);
  });

  it("refuse la génération tant qu'un champ clé est inconnu", () => {
    const brief = must(answerQuestion(start(), "audience", "Familles avec jardin", T1));
    expect(canGenerate(brief)).toBe(false);
    expect(confirmForGeneration(brief, T2)).toEqual({ ok: false, error: "key_fields_missing" });
  });

  it("confirme en une seule version quand les champs clés sont renseignés, sans exiger les autres", () => {
    const ready = fillKeys(start());
    expect(canGenerate(ready)).toBe(true);
    expect(canRecommend(ready)).toBe(false);

    const confirmed = must(confirmForGeneration(ready, T2));
    expect(confirmed).toMatchObject({
      version: ready.version + 1,
      state: "recommendations_allowed",
      confirmedAt: T2,
      confirmedVersion: ready.version + 1,
    });
    expect(canRecommend(confirmed)).toBe(true);
    // Les champs secondaires restent inconnus : rien n'est inventé pour eux, et ils ne sont plus demandés.
    expect(entry(confirmed, "margin")).toMatchObject({ origin: "unknown", asked: true });
    expect(nextQuestion(confirmed)).toBeNull();
  });

  it("ne crée pas de version quand le brief est déjà confirmé et inchangé", () => {
    const confirmed = must(confirmForGeneration(fillKeys(start()), T2));
    expect(must(confirmForGeneration(confirmed, T2))).toBe(confirmed);
  });

  it("une correction après génération demande une nouvelle confirmation implicite", () => {
    const confirmed = must(confirmForGeneration(fillKeys(start()), T1));
    const corrected = must(answerQuestion(confirmed, "tone", "Proche et familier", T2));
    expect(canRecommend(corrected)).toBe(false);
    expect(canGenerate(corrected)).toBe(true);
    expect(must(confirmForGeneration(corrected, T2)).version).toBe(corrected.version + 1);
  });

  it("un brief confirmé avant le correctif reste générable même avec des champs clés inconnus", () => {
    const legacy = must(
      allowRecommendations(must(confirmBrief(skipRemainingQuestions(start(), T1), T1))),
    );
    expect(keyFieldProgress(legacy).missing.length).toBeGreaterThan(0);
    expect(canGenerate(legacy)).toBe(true);
  });

  it("propose des cases à cocher par information, avec les régions du pack marché", () => {
    const groups = briefChoices("audience", { audienceRegions: ["Tunis", "Sfax"] });
    expect(groups.map((group) => group.label)).toEqual(["Qui", "Âge", "Région"]);
    expect(groups[2]?.options).toEqual(["Tunis", "Sfax", "Autre"]);
    expect(briefChoices("problem", { audienceRegions: [] })).toEqual([]);
  });

  it("assemble les cases cochées et la précision en une réponse", () => {
    expect(composeAnswer([["Femmes"], ["25-35 ans", "35 ans et plus"], []], " peau grasse ")).toBe(
      "Femmes · 25-35 ans, 35 ans et plus · peau grasse",
    );
    expect(composeAnswer([[], []], "  ")).toBe("");
  });
});
