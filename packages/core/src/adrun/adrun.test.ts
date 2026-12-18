import { describe, expect, it } from "vitest";
import { findComplianceIssues } from "../creative/compliance.js";
import { TN_MARKET } from "../market/tn.js";
import { BATTLEFIELDS, DEMO_SERUM } from "../strategist/index.js";
import {
  AD_SCREENS,
  BASE_FORBIDDEN,
  MAX_TEST_CREATIVES,
  adBlocked,
  adBriefText,
  adHook,
  adPaste,
  adProgress,
  adQuestions,
  adRunTitle,
  adScript,
  applyAdAction,
  budgetChoices,
  capLines,
  clientDone,
  createAdRun,
  currentPrompt,
  duelOpinion,
  duelSides,
  ficheCount,
  ficheLines,
  pageReading,
  parseAdRuns,
  parseAmount,
  readCod,
  serializeAdRuns,
  terrainOptions,
  testPlan,
  MAX_TEST_DAYS,
  type AdAction,
  type AdRun,
} from "./index.js";

const NOW = "2026-12-07T10:00:00.000Z";
const LATER = "2026-12-07T11:00:00.000Z";

const act = (run: AdRun, ...actions: AdAction[]): AdRun =>
  actions.reduce((current, action) => applyAdAction(current, action, LATER), run);

const fresh = (): AdRun => createAdRun({ id: "ad-1", now: NOW });
const READ: AdAction = {
  type: "read_page",
  entry: { kind: "link", label: DEMO_SERUM.url },
};

/** Jusqu'à l'étape « Ton client », en répondant précisément à chaque question. */
function withClient(): AdRun {
  return act(
    fresh(),
    READ,
    { type: "advance" },
    { type: "answer", text: "Celles qui ont déjà essayé plusieurs sérums" },
    { type: "answer", text: "Elle a essayé plusieurs produits, sans résultat" },
    { type: "answer", text: "Peur que ça ne marche pas, comme les autres" },
    { type: "answer", text: "Le produit et son packaging" },
    { type: "answer", text: "Les deux" },
  );
}

/** Jusqu'aux pubs : terrain de la confiance, angle « transparence ». */
function withAds(): AdRun {
  return act(
    withClient(),
    { type: "advance" },
    { type: "choose_terrain", id: "trust" },
    { type: "advance" },
    { type: "choose_angle", id: "trust.transparency" },
    { type: "advance" },
    { type: "advance" },
  );
}

describe("étape 1 : ton produit", () => {
  it("compte ce que la page affiche, promet et ne dit pas, sans rien ajouter", () => {
    const reading = pageReading(DEMO_SERUM);
    expect(reading.seen).toEqual([
      "Sérum purifiant et exfoliant",
      "Format 30 ml",
      "Prix 79 TND",
      "En stock",
    ]);
    expect(reading.toProve).toBe(DEMO_SERUM.pageClaims);
    expect(reading.missing).toBe(DEMO_SERUM.unknown);
  });

  it("bloque la suite tant que la page n'est pas lue", () => {
    const run = fresh();
    expect(adBlocked(run)).toBe(true);
    expect(applyAdAction(run, { type: "advance" }, LATER)).toBe(run);
    expect(adRunTitle(run)).toBeNull();

    const read = act(run, READ);
    expect(adBlocked(read)).toBe(false);
    expect(adRunTitle(read)).toBe("Éclat Net · 30 ml");
    expect(read.updatedAt).toBe(LATER);
    expect(act(read, { type: "advance" }).screen).toBe("client");
  });

  it("refuse une entrée vide", () => {
    const run = fresh();
    expect(act(run, { type: "read_page", entry: { kind: "link", label: "   " } })).toBe(run);
  });
});

describe("étape 2 : ton client", () => {
  it("pose cinq questions au plus", () => {
    expect(adQuestions(DEMO_SERUM)).toHaveLength(5);
  });

  it("relance une cible trop large, une seule fois, puis avance", () => {
    const start = act(fresh(), READ, { type: "advance" });
    const challenged = act(start, { type: "answer", text: "Les femmes de 25 à 35 ans" });
    expect(challenged.question).toBe(0);
    expect(challenged.challenged).toBe(true);
    expect(challenged.fiche.audience).toEqual({
      text: "Les femmes de 25 à 35 ans",
      status: "confirmed",
    });
    expect(currentPrompt(challenged, DEMO_SERUM)).toMatchObject({
      note: "C'est trop large. Ces situations ne déclenchent pas le même achat.",
      ask: "Quel problème veux-tu traiter en premier ?",
    });

    const resolved = act(challenged, { type: "answer", text: "Les imperfections actuelles" });
    expect(resolved.question).toBe(1);
    expect(resolved.challenged).toBe(false);
    expect(resolved.fiche.problem).toEqual({
      text: "Les imperfections actuelles",
      status: "confirmed",
    });
    expect(resolved.lastAnswer).toBe("Les imperfections actuelles");
  });

  it("garde la première réponse si la relance reste sans réponse", () => {
    const run = act(
      fresh(),
      READ,
      { type: "advance" },
      { type: "answer", text: "les femmes" },
      { type: "answer", text: null },
    );
    expect(run.question).toBe(1);
    expect(run.fiche.audience?.text).toBe("Les femmes");
    expect(run.fiche.problem).toBeNull();
  });

  it("ne relance pas une cible précise", () => {
    const run = act(
      fresh(),
      READ,
      { type: "advance" },
      {
        type: "answer",
        text: "Celles qui ont déjà essayé plusieurs sérums",
      },
    );
    expect(run.question).toBe(1);
    expect(run.challenged).toBe(false);
  });

  it("creuse « le prix » avant de l'accepter comme objection", () => {
    const run = act(
      fresh(),
      READ,
      { type: "advance" },
      { type: "answer", text: "Celles qui ont déjà essayé plusieurs sérums" },
      { type: "answer", text: null },
      { type: "answer", text: "Le prix" },
    );
    expect(run.challenged).toBe(true);
    const resolved = act(run, { type: "answer", text: "Savoir combien de temps dure le flacon" });
    expect(resolved.fiche.objection?.text).toBe(
      "Le prix : savoir combien de temps dure le flacon.",
    );
    expect(resolved.question).toBe(3);
  });

  it("transforme « Je ne sais pas » en hypothèse, dite comme telle", () => {
    const run = act(fresh(), READ, { type: "advance" }, { type: "answer", text: null });
    expect(run.fiche.audience?.status).toBe("hypothesis");
    expect(run.question).toBe(1);
    expect(run.lastAnswer).toBe("");
  });

  it("remplit la fiche et débloque le terrain à la dernière réponse", () => {
    const start = act(fresh(), READ);
    expect(ficheCount(fresh())).toBe(0);
    // Dès la lecture de la page, le problème est déduit de ses promesses.
    expect(ficheCount(start)).toBe(1);
    expect(ficheLines(start).find((line) => line.slot === "problem")?.status).toBe("deduced");

    const done = withClient();
    expect(clientDone(done)).toBe(true);
    expect(adBlocked(done)).toBe(false);
    expect(ficheCount(done)).toBe(6);
    expect(currentPrompt(done, DEMO_SERUM)).toBeNull();
    // Une réponse de plus ne change rien.
    expect(act(done, { type: "answer", text: "Autre chose" })).toBe(done);
  });
});

describe("étape 3 : ton angle", () => {
  it("propose trois terrains au plus, dont un seul conseillé, en premier", () => {
    const options = terrainOptions(withClient());
    expect(options).toHaveLength(3);
    expect(options.filter((option) => option.recommended)).toHaveLength(1);
    expect(options[0]?.recommended).toBe(true);
    // Sans preuve de résultat : la confiance, qui n'en demande pas.
    expect(options[0]?.battlefield.id).toBe("trust");
  });

  it("conseille la simplicité quand le problème confirmé est la routine", () => {
    const run = act(
      fresh(),
      READ,
      { type: "advance" },
      { type: "answer", text: "Les femmes de 25 à 35 ans" },
      { type: "answer", text: "Une routine trop compliquée" },
    );
    expect(terrainOptions(run)[0]?.battlefield.id).toBe("simplify");
  });

  it("met deux angles face à face et défend celui qu'on peut tourner tout de suite", () => {
    const run = act(withClient(), { type: "advance" }, { type: "choose_terrain", id: "trust" });
    const sides = duelSides(run);
    expect(sides.map((side) => side.angle.id)).toEqual(["trust.transparency", "trust.skeptic"]);
    expect(sides.map((side) => side.ready)).toEqual([true, false]);
    const opinion = duelOpinion(run);
    expect(opinion.defends).toBe("trust.transparency");
    expect(opinion.text).toContain("C'est toi qui décides.");
  });

  it("rend l'angle « témoignage » tournable quand le commerçant a des avis avec accord", () => {
    const run = act(
      fresh(),
      READ,
      { type: "advance" },
      { type: "answer", text: null },
      { type: "answer", text: null },
      { type: "answer", text: null },
      { type: "answer", text: "Des avis clients, avec leur accord" },
      { type: "answer", text: null },
      { type: "advance" },
      { type: "choose_terrain", id: "trust" },
    );
    expect(duelSides(run).map((side) => side.ready)).toEqual([true, true]);
  });

  it("refuse un angle qui n'est pas dans le duel", () => {
    const run = act(withClient(), { type: "advance" }, { type: "choose_terrain", id: "trust" });
    expect(act(run, { type: "choose_angle", id: "marks.diary" })).toBe(run);
    expect(act(run, { type: "advance" }).screen).toBe("duel");
    expect(adBlocked(act(run, { type: "advance" }))).toBe(true);
  });

  it("écrit le cap en cinq lignes, interdits compris", () => {
    const lines = capLines(withAds());
    expect(lines?.map((line) => line.key)).toEqual([
      "audience",
      "terrain",
      "angle",
      "promise",
      "forbidden",
    ]);
    expect(lines?.[0]?.text).toBe("Celles qui ont déjà essayé plusieurs sérums");
    expect(lines?.[2]?.text).toBe("La transparence d'abord");
    expect(lines?.[4]?.text).toBe(BASE_FORBIDDEN);
    expect(capLines(fresh())).toBeNull();
  });

  it("laisse réécrire la cible et ajouter un interdit, sans jamais retirer la base", () => {
    const run = act(
      withAds(),
      { type: "edit_cap", key: "audience", value: "  Les déçues   des sérums " },
      { type: "edit_cap", key: "forbidden", value: "Citer d'autres marques" },
    );
    const lines = capLines(run);
    expect(lines?.[0]?.text).toBe("Les déçues des sérums");
    expect(lines?.[4]?.text).toBe(`${BASE_FORBIDDEN} · Citer d'autres marques`);
    const cleared = act(run, { type: "edit_cap", key: "forbidden", value: "" });
    expect(capLines(cleared)?.[4]?.text).toBe(BASE_FORBIDDEN);
  });

  it("refuse d'inscrire une promesse interdite au cap", () => {
    const before = withAds();
    const refused = act(before, {
      type: "edit_cap",
      key: "promise",
      value: "Résultat garanti en 7 jours",
    });
    expect(refused.capEdits.promise).toBeNull();
    expect(refused.refusedPromise).toMatch(/garanti/i);
    expect(capLines(refused)?.[3]?.text).toBe(capLines(before)?.[3]?.text);

    const accepted = act(refused, {
      type: "edit_cap",
      key: "promise",
      value: "Tu vois le produit avant de décider.",
    });
    expect(accepted.capEdits.promise).toBe("Tu vois le produit avant de décider.");
    expect(accepted.refusedPromise).toBeNull();
  });

  it("repart de l'angle quand le terrain change", () => {
    const run = act(withAds(), { type: "toggle_hook_lock" }, { type: "open", screen: "terrain" });
    const changed = act(run, { type: "choose_terrain", id: "simplify" });
    expect(changed.angleId).toBeNull();
    expect(changed.lockedHook).toBeNull();
    expect(changed.reached).toBe("terrain");
    expect(act(changed, { type: "open", screen: "ads" }).screen).toBe("terrain");
  });
});

describe("étape 4 : tes pubs", () => {
  it("écrit un script de 15 secondes en cinq lignes minutées", () => {
    const script = adScript(withAds());
    expect(script?.map((line) => line.time)).toEqual([
      "0–2 s",
      "2–5 s",
      "5–10 s",
      "10–13 s",
      "13–15 s",
    ]);
    expect(script?.[0]?.text).toBe(
      "Je ne vais pas te promettre une peau parfaite. Je vais te montrer ce que tu achètes.",
    );
    expect(adScript(fresh())).toBeNull();
  });

  it("ne parle du paiement à la livraison que si le commerçant l'a confirmé", () => {
    const unknown = withAds();
    const text = (run: AdRun): string => `${adBriefText(run)} ${adPaste(run)?.body ?? ""}`;
    expect(text(unknown)).not.toMatch(/livraison/i);
    expect(text(act(unknown, { type: "set_cod", cod: false }))).not.toMatch(/livraison/i);
    const confirmed = act(unknown, { type: "set_cod", cod: true });
    expect(adScript(confirmed)?.[3]?.text).toMatch(/Paiement à la livraison/);
    expect(adPaste(confirmed)?.body).toMatch(/Paiement à la livraison\.$/);
  });

  it("change le hook à chaque version, sauf s'il est verrouillé", () => {
    const run = withAds();
    const first = adHook(run);
    const second = act(run, { type: "next_version" });
    expect(adHook(second)).not.toBe(first);

    const locked = act(run, { type: "toggle_hook_lock" });
    expect(locked.lockedHook).toBe(first);
    const again = act(locked, { type: "next_version" }, { type: "next_version" });
    expect(again.version).toBe(3);
    expect(adHook(again)).toBe(first);
    // L'appel à l'action, lui, suit la version : il reste quelque chose de nouveau à lire.
    expect(adScript(again)?.[4]?.text).not.toBe(adScript(locked)?.[4]?.text);
    // Déverrouiller rend le hook à la version en cours.
    expect(adHook(act(again, { type: "toggle_hook_lock" }))).not.toBe(first);
  });

  it("ne change jamais le cap quand on demande une autre version", () => {
    const run = withAds();
    const next = act(run, { type: "next_version" }, { type: "next_version" });
    expect(capLines(next)).toEqual(capLines(run));
  });

  it("n'écrit ni arabe ni promesse interdite, quelle que soit la version", () => {
    for (const terrain of BATTLEFIELDS.slice(0, 3)) {
      let run = act(withClient(), { type: "advance" }, { type: "choose_terrain", id: terrain.id });
      const [side] = duelSides(run);
      run = act(run, { type: "advance" }, { type: "choose_angle", id: side?.angle.id ?? "" });
      for (let version = 1; version <= 4; version += 1) {
        const text = adBriefText(run);
        expect(text).not.toMatch(/[؀-ۿ]/);
        expect(findComplianceIssues([text]).filter((issue) => issue.severity === "block")).toEqual(
          [],
        );
        run = act(run, { type: "next_version" });
      }
    }
  });

  it("coche et décoche les plans filmés", () => {
    const run = act(
      withAds(),
      { type: "toggle_shot", index: 2 },
      { type: "toggle_shot", index: 0 },
    );
    expect(run.shotsDone).toEqual([0, 2]);
    expect(act(run, { type: "toggle_shot", index: 0 }).shotsDone).toEqual([2]);
    expect(act(run, { type: "toggle_shot", index: 9 })).toBe(run);
  });

  it("garde le brouillon Derja du commerçant, sans rien générer", () => {
    const run = act(
      withAds(),
      { type: "set_ad_language", language: "derja" },
      { type: "set_draft", language: "derja", text: "mon brouillon" },
    );
    expect(run.adLanguage).toBe("derja");
    expect(run.drafts).toEqual({ derja: "mon brouillon", ar: "" });
  });
});

describe("plan de test", () => {
  const ads = TN_MARKET.ads;

  it("propose des budgets en dollars tirés du pack marché", () => {
    expect(ads.currency).toBe("USD");
    expect(budgetChoices(ads)).toEqual([15, 25, 30]);
  });

  it("partage le budget à parts égales entre trois créas au plus", () => {
    const plan = testPlan(act(withAds(), { type: "set_budget", usdPerDay: 30 }), ads);
    expect(plan?.creatives.map((creative) => creative.role)).toEqual([
      "exploit",
      "iterate",
      "explore",
    ]);
    expect(plan?.creatives.map((creative) => creative.usdPerDay)).toEqual([10, 10, 10]);
    expect(plan?.creatives).toHaveLength(MAX_TEST_CREATIVES);
    expect(plan?.parallel).toBe(3);
    expect(plan?.series).toBe(1);
    expect(plan?.days).toEqual(ads.testDays.value);
    expect(plan?.totalUsd).toEqual({ min: 90, max: 150 });
    expect(plan?.underfunded).toBe(false);
    expect(plan?.sources[0]?.ref).toContain("règle terrain");
  });

  it("explore l'autre angle du duel, et dit quelle preuve il faut d'abord", () => {
    const plan = testPlan(withAds(), ads);
    const explore = plan?.creatives[2];
    expect(explore?.angle.id).toBe("trust.skeptic");
    expect(explore?.proofFirst).toContain("accord écrit");
    expect(plan?.creatives[0]?.proofFirst).toBeNull();
  });

  it("allonge le test quand le budget ne fait pas tourner les trois créas ensemble", () => {
    const two = testPlan(act(withAds(), { type: "set_budget", usdPerDay: 10 }), ads);
    expect(two?.parallel).toBe(2);
    expect(two?.series).toBe(2);
    expect(two?.creatives.map((creative) => creative.series)).toEqual([1, 1, 2]);
    expect(two?.creatives.map((creative) => creative.usdPerDay)).toEqual([5, 5, 10]);
    expect(two?.days).toEqual({ min: 6, max: 10 });
    expect(two?.totalUsd).toEqual({ min: 60, max: 100 });

    const one = testPlan(act(withAds(), { type: "set_budget", usdPerDay: 8 }), ads);
    expect(one?.creatives).toHaveLength(MAX_TEST_CREATIVES);
    expect(one?.creatives.map((creative) => creative.series)).toEqual([1, 2, 3]);
    expect(one?.days).toEqual({ min: 9, max: 15 });
    expect(one?.underfunded).toBe(false);

    const tiny = testPlan(act(withAds(), { type: "set_budget", usdPerDay: 3 }), ads);
    expect(tiny?.series).toBe(3);
    expect(tiny?.underfunded).toBe(true);
  });

  it("ne dépasse jamais 30 jours de test", () => {
    const slow = { ...ads, testDays: { ...ads.testDays, value: { min: 8, max: 14 } } };
    const plan = testPlan(act(withAds(), { type: "set_budget", usdPerDay: 5 }), slow);
    expect(MAX_TEST_DAYS).toBe(30);
    expect(plan?.maxDays).toBe(30);
    expect(plan?.days).toEqual({ min: 24, max: 30 });
    expect(plan?.totalUsd).toEqual({ min: 120, max: 150 });
  });

  it("refuse un budget nul ou absurde", () => {
    const run = withAds();
    expect(act(run, { type: "set_budget", usdPerDay: 0 })).toBe(run);
    expect(act(run, { type: "set_budget", usdPerDay: Number.NaN })).toBe(run);
  });
});

describe("résultats en paiement à la livraison", () => {
  const draft = { spend: "120", orders: "24", confirmed: "15", delivered: "12", margin: "30" };

  it("lit les montants saisis à la française", () => {
    expect(parseAmount("12,5")).toBe(12.5);
    expect(parseAmount(" 1 200 ")).toBe(1200);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("-3")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
  });

  it("calcule le Break Even : marge × confirmation × livraison", () => {
    const reading = readCod(draft);
    expect(reading.costPerOrder).toBe(5);
    expect(reading.confirmationRate).toBeCloseTo(0.625);
    expect(reading.deliveryRate).toBeCloseTo(0.8);
    expect(reading.breakEven).toBeCloseTo(15);
    expect(reading.costPerDelivered).toBe(10);
    expect(reading.verdict).toBe("under");
  });

  it("situe le coût par commande sous, autour ou au-dessus du Break Even", () => {
    expect(readCod({ ...draft, spend: "360" }).verdict).toBe("around");
    expect(readCod({ ...draft, spend: "410" }).verdict).toBe("around");
    expect(readCod({ ...draft, spend: "480" }).verdict).toBe("above");
  });

  it("ne conclut rien sans commandes, sans marge ou sans livraison", () => {
    expect(readCod({ ...draft, orders: "" }).verdict).toBe("insufficient");
    expect(readCod({ ...draft, margin: "" }).verdict).toBe("insufficient");
    expect(readCod({ ...draft, delivered: "0" }).verdict).toBe("insufficient");
    expect(readCod({ ...draft, orders: "0" }).costPerOrder).toBeNull();
  });

  it("signale une saisie incohérente au lieu de calculer", () => {
    const tooMany = readCod({ ...draft, confirmed: "30" });
    expect(tooMany.issue).toBe("confirmed_over_orders");
    expect(tooMany.verdict).toBe("insufficient");
    expect(readCod({ ...draft, delivered: "16" }).issue).toBe("delivered_over_confirmed");
  });

  it("prépare le test suivant en gardant la fiche et l'offre", () => {
    const run = act(
      withAds(),
      { type: "set_cod", cod: true },
      { type: "advance" },
      { type: "set_result", key: "orders", value: "24" },
    );
    expect(run.screen).toBe("results");
    const next = act(run, { type: "next_test" });
    expect(next.screen).toBe("terrain");
    expect(next.round).toBe(2);
    expect(next.terrainId).toBeNull();
    expect(next.angleId).toBeNull();
    expect(next.results.orders).toBe("");
    expect(next.fiche).toBe(run.fiche);
    expect(next.offer.cod).toBe(true);
    expect(ficheCount(next)).toBe(6);
  });
});

describe("navigation et enregistrement", () => {
  it("avance d'écran en écran et revient en arrière sans rien perdre", () => {
    const run = withAds();
    expect(run.screen).toBe("ads");
    expect(run.reached).toBe("ads");
    expect(adProgress(run)).toMatchObject({ step: 4, adsReady: true });
    const back = act(run, { type: "back" }, { type: "back" });
    expect(back.screen).toBe("duel");
    expect(back.reached).toBe("ads");
    expect(act(back, { type: "open", screen: "ads" }).screen).toBe("ads");
    expect(act(back, { type: "open", screen: "results" }).screen).toBe("duel");
    expect(AD_SCREENS).toHaveLength(7);
  });

  it("rend le même objet quand rien ne change", () => {
    const run = fresh();
    expect(applyAdAction(run, { type: "back" }, LATER)).toBe(run);
    expect(applyAdAction(run, { type: "next_version" }, LATER)).toBe(run);
  });

  it("relit ce qu'il a enregistré, et ignore le reste", () => {
    const runs = [withAds(), fresh()];
    expect(parseAdRuns(serializeAdRuns(runs))).toEqual(runs);
    expect(parseAdRuns(null)).toEqual([]);
    expect(parseAdRuns("{pas du json")).toEqual([]);
    expect(parseAdRuns(JSON.stringify({ version: 99, runs }))).toEqual([]);
    const broken = JSON.stringify({ version: 1, runs: [{ id: "x" }, fresh()] });
    expect(parseAdRuns(broken)).toHaveLength(1);
  });
});
