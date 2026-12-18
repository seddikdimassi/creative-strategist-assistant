import { describe, expect, it } from "vitest";
import {
  allowRecommendations,
  answerQuestion,
  confirmBrief,
  skipRemainingQuestions,
  startDiscovery,
  type ProductBrief,
} from "../discovery.js";
import { extractProduct } from "../product-extraction.js";
import { findComplianceIssues } from "./compliance.js";
import { generatePortfolio } from "./generate.js";
import type { LlmProvider } from "./llm.js";
import { createMockLlmProvider, SIMULATED_DERJA_PREFIX } from "./mock-llm.js";
import {
  CONFIDENCE_CAP,
  finalizePortfolio,
  pickFreeAngle,
  RAW_PORTFOLIO_SCHEMA,
  type RawPortfolio,
} from "./portfolio.js";
import {
  buildCreativePrompt,
  CREATIVE_SYSTEM_PROMPT,
  readBriefFromPrompt,
  type LanguageContext,
} from "./prompt.js";

const NOW = "2026-12-06T09:00:00.000Z";
const URL = "https://www.boutique.example.tn/product/lampe-solaire";
const HTML = `<script id="storefront-bootstrap" type="application/json">${JSON.stringify({
  data: {
    store: { currency: "TND" },
    products: [{ name: "Lampe solaire", urlSlug: "lampe-solaire", salePrice: 29, shippingFee: 7 }],
  },
})}</script>`;

const LANGUAGE: LanguageContext = {
  packId: "tn-derja",
  languageName: "Derja tunisienne",
  scripts: ["arabic", "latin", "arabizi"],
  registers: [],
  approvedTerms: [],
  taboos: [],
};

function ok(result: ReturnType<typeof answerQuestion>): ProductBrief {
  if (!result.ok) throw new Error(result.error);
  return result.brief;
}

/** Brief confirmé : cible et problème donnés par le client, le reste passé. */
function confirmedBrief(extra: Partial<Record<"proof", string>> = {}): ProductBrief {
  let brief = startDiscovery(extractProduct(HTML, URL, NOW), NOW);
  brief = ok(answerQuestion(brief, "audience", "Familles avec jardin", NOW));
  brief = ok(answerQuestion(brief, "problem", "Jardin sombre le soir", NOW));
  if (extra.proof) brief = ok(answerQuestion(brief, "proof", extra.proof, NOW));
  brief = skipRemainingQuestions(brief, NOW);
  return ok(allowRecommendations(ok(confirmBrief(brief, NOW))));
}

const META = {
  providerId: "test",
  model: "test",
  simulated: true,
  promptVersion: "test",
  languagePackId: "tn-derja",
};

const hook = { text: "x", script: "latin" as const, register: "familier", translationFr: "x" };
const concept = {
  title: "Concept",
  format: "demo" as const,
  description: "Démonstration",
  hooks: [hook],
  miniScript: {
    durationSeconds: 20,
    beats: [{ timing: "0-3 s", visual: "v", voiceover: "x", onScreenText: "", translationFr: "x" }],
  },
};
function rawAngle(over: Partial<RawPortfolio["angles"][number]> = {}) {
  return {
    key: "a",
    personaKey: "persona_1",
    title: "Angle",
    promise: "Une lumière douce le soir",
    claimKind: "none" as const,
    strength: 0.5,
    basis: ["audience" as const],
    status: "inference" as const,
    confidence: 0.9,
    subAngles: [{ title: "Sous-angle", rationale: "r", concepts: [concept] }],
    ...over,
  };
}
function raw(angles: RawPortfolio["angles"]): RawPortfolio {
  return {
    personas: [
      {
        key: "persona_1",
        label: "Famille",
        description: "d",
        motivations: [],
        objections: [],
        basis: ["audience"],
        status: "inference",
        confidence: 0.9,
      },
    ],
    angles,
    warnings: [],
  };
}

describe("generatePortfolio", () => {
  it("refuse un brief non confirmé (AC-21)", async () => {
    const brief = startDiscovery(extractProduct(HTML, URL, NOW), NOW);
    const result = await generatePortfolio({
      brief,
      language: LANGUAGE,
      provider: createMockLlmProvider(),
      now: NOW,
    });
    expect(result).toEqual({ ok: false, error: "brief_not_confirmed" });
  });

  it("produit avec le fournisseur simulé un portefeuille complet et marqué comme simulé", async () => {
    const brief = confirmedBrief();
    const result = await generatePortfolio({
      brief,
      language: LANGUAGE,
      provider: createMockLlmProvider(),
      now: NOW,
    });
    if (!result.ok) throw new Error(result.error);
    const { portfolio } = result;
    expect(portfolio.meta.simulated).toBe(true);
    expect(portfolio.briefVersion).toBe(brief.version);
    expect(portfolio.personas).toHaveLength(3);
    expect(portfolio.angles.length).toBeGreaterThanOrEqual(3);
    expect(portfolio.personas[0]?.description).toContain("Familles avec jardin");

    const hooks = portfolio.angles.flatMap((a) =>
      a.subAngles.flatMap((s) => s.concepts.flatMap((c) => c.hooks)),
    );
    expect(hooks.length).toBeGreaterThan(0);
    for (const h of hooks) {
      expect(h.text.startsWith(SIMULATED_DERJA_PREFIX)).toBe(true);
      expect(h.review).toBe("pending_native_review");
      expect(h.status).toBe("hypothesis");
    }
    // Rien de généré n'est jamais un fait.
    const statuses = [...portfolio.personas, ...portfolio.angles].map((item) => item.status);
    expect(statuses).not.toContain("fact");
    expect(statuses).not.toContain("claim");
    // Les sources pointent vers la version exacte du brief.
    expect(portfolio.personas[0]?.sources.map((s) => s.ref)).toContain(
      `brief:v${brief.version}#audience`,
    );
    expect(result.usage.outputTokens).toBeGreaterThan(0);
  });

  it("transmet l'erreur du fournisseur sans portefeuille", async () => {
    const refusing: LlmProvider = {
      id: "x",
      simulated: false,
      complete: async () => ({ ok: false, error: "refused", providerId: "x" }),
    };
    const result = await generatePortfolio({
      brief: confirmedBrief(),
      language: LANGUAGE,
      provider: refusing,
      now: NOW,
    });
    expect(result).toEqual({ ok: false, error: "refused" });
  });

  it("signale un portefeuille vide", async () => {
    const empty: LlmProvider = {
      id: "x",
      simulated: false,
      complete: async <T>() => ({
        ok: true as const,
        output: { personas: [], angles: [], warnings: [] } as T,
        providerId: "x",
        model: "m",
        usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
      }),
    };
    const result = await generatePortfolio({
      brief: confirmedBrief(),
      language: LANGUAGE,
      provider: empty,
      now: NOW,
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toBe("empty_portfolio");
  });
});

describe("finalizePortfolio", () => {
  it("rétrograde en hypothèse un élément appuyé seulement sur des thèmes inconnus", () => {
    const portfolio = finalizePortfolio(
      raw([rawAngle({ basis: ["margin"], confidence: 0.95 })]),
      confirmedBrief(),
      META,
      NOW,
    );
    const angle = portfolio.angles[0];
    expect(angle?.status).toBe("hypothesis");
    expect(angle?.confidence).toBe(CONFIDENCE_CAP.hypothesis);
    expect(angle?.sources).toEqual([]);
  });

  it("plafonne la confiance d'une inférence", () => {
    const portfolio = finalizePortfolio(raw([rawAngle()]), confirmedBrief(), META, NOW);
    expect(portfolio.personas[0]?.confidence).toBe(CONFIDENCE_CAP.inference);
  });

  it("calcule la sécurité des angles selon la promesse et la preuve", () => {
    const angles = [
      rawAngle({ key: "1", claimKind: "none" }),
      rawAngle({ key: "2", claimKind: "benefit" }),
      rawAngle({ key: "3", claimKind: "health" }),
      rawAngle({ key: "4", promise: "Résultats garantis dès le premier soir" }),
    ];
    const without = finalizePortfolio(raw(angles), confirmedBrief(), META, NOW);
    expect(without.angles.map((a) => a.safety)).toEqual([
      "safe",
      "needs_proof",
      "blocked",
      "blocked",
    ]);
    const withProof = finalizePortfolio(
      raw(angles),
      confirmedBrief({ proof: "120 avis vérifiés" }),
      META,
      NOW,
    );
    expect(withProof.angles[1]?.safety).toBe("needs_validation");
    expect(withProof.angles[3]?.compliance[0]?.rule).toBe("guaranteed_result");
  });

  it("écarte un angle sans persona et applique les limites", () => {
    const many = Array.from({ length: 12 }, (_, i) => rawAngle({ key: `a${i}` }));
    many.push(rawAngle({ personaKey: "inconnu" }));
    const portfolio = finalizePortfolio(raw(many), confirmedBrief(), META, NOW);
    expect(portfolio.angles).toHaveLength(8);
    expect(portfolio.angles.every((a) => a.personaId === "p1")).toBe(true);
    expect(portfolio.angles[0]?.subAngles[0]?.concepts[0]?.hooks[0]?.id).toBe("a1s1c1h1");
  });

  it("borne les valeurs aberrantes du modèle", () => {
    const portfolio = finalizePortfolio(
      raw([rawAngle({ strength: 7, confidence: -2 })]),
      confirmedBrief(),
      META,
      NOW,
    );
    expect(portfolio.angles[0]?.strength).toBe(1);
    expect(portfolio.angles[0]?.confidence).toBe(0);
  });
});

describe("pickFreeAngle", () => {
  it("choisit le plus sûr, puis le plus fort, jamais un angle bloqué", () => {
    const portfolio = finalizePortfolio(
      raw([
        rawAngle({ key: "1", claimKind: "health", strength: 1 }),
        rawAngle({ key: "2", claimKind: "benefit", strength: 0.9 }),
        rawAngle({ key: "3", claimKind: "none", strength: 0.4 }),
        rawAngle({ key: "4", claimKind: "none", strength: 0.6 }),
      ]),
      confirmedBrief(),
      META,
      NOW,
    );
    expect(pickFreeAngle(portfolio)?.id).toBe("a4");
  });

  it("ne renvoie rien si tous les angles sont bloqués", () => {
    const portfolio = finalizePortfolio(
      raw([rawAngle({ claimKind: "health" })]),
      confirmedBrief(),
      META,
      NOW,
    );
    expect(pickFreeAngle(portfolio)).toBeNull();
  });
});

describe("findComplianceIssues", () => {
  it.each([
    ["Guérit l'acné en une semaine", "health_claim", "block"],
    ["Un médicament naturel", "health_claim", "block"],
    ["Efficace à 100 %", "guaranteed_result", "block"],
    ["Effet miracle", "guaranteed_result", "block"],
    ["Faites votre diagnostic de peau", "diagnosis", "block"],
    ["Le meilleur du marché", "absolute_claim", "warn"],
    ["Photos avant/après", "before_after", "warn"],
    ["Sans effets secondaires", "safety_claim", "warn"],
  ])("« %s » → %s", (text, rule, severity) => {
    expect(findComplianceIssues([text])).toContainEqual(
      expect.objectContaining({ rule, severity }),
    );
  });

  it("laisse passer un texte sans promesse", () => {
    expect(findComplianceIssues(["Une lumière douce pour vos soirées au jardin"])).toEqual([]);
    // « traite » seul (ex. « on traite votre commande ») n'est pas une promesse de santé.
    expect(findComplianceIssues(["On traite votre commande en 24 h"])).toEqual([]);
  });
});

describe("prompts", () => {
  it("garde un prompt système stable, sans date ni identifiant", () => {
    expect(CREATIVE_SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(CREATIVE_SYSTEM_PROMPT).toContain("persona → angle → sous-angle → concept → hook");
  });

  it("embarque le brief confirmé et le relit", () => {
    const brief = confirmedBrief();
    const prompt = buildCreativePrompt(brief, LANGUAGE);
    const payload = readBriefFromPrompt(prompt);
    expect(payload?.version).toBe(brief.version);
    expect(payload?.entries.find((e) => e.topic === "audience")?.value).toBe(
      "Familles avec jardin",
    );
    expect(readBriefFromPrompt("pas de brief")).toBeNull();
  });

  it("le schéma de sortie interdit les statuts réservés (fact, claim)", () => {
    const bad = raw([rawAngle()]);
    const tampered = { ...bad, personas: [{ ...bad.personas[0], status: "fact" }] };
    expect(RAW_PORTFOLIO_SCHEMA.safeParse(tampered).success).toBe(false);
  });
});

describe("fournisseur simulé", () => {
  it("ne traite que la génération de briefs", async () => {
    const result = await createMockLlmProvider().complete({
      task: "extraction",
      system: "",
      prompt: "",
      schema: RAW_PORTFOLIO_SCHEMA,
      maxOutputTokens: 10,
    });
    expect(result.ok).toBe(false);
  });
});
