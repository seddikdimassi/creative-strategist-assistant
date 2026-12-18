import { describe, expect, it } from "vitest";
import {
  adsBudgetAnswerSchema,
  adsGlossary,
  budgetOptions,
  describeBudgetPlan,
  formatUsd,
  NBSP,
  overrideAdsParam,
  planAdsBudget,
  TN_MARKET,
  type AdsBudgetPlan,
} from "./index.js";

const NOW = "2026-12-06T12:00:00.000Z";
const TN = TN_MARKET.ads;

function daily(usdPerDay: number, params = TN): Extract<AdsBudgetPlan, { kind: "daily" }> {
  const plan = planAdsBudget({ kind: "daily", usdPerDay }, params, NOW).value;
  if (plan.kind !== "daily") throw new Error("plan quotidien attendu");
  return plan;
}

describe("pack marché tn", () => {
  it("lit coût par créa, CPM et durée de test comme des hypothèses sourcées", () => {
    expect(TN.currency).toBe("USD");
    expect(TN.costPerCreativePerDay.value).toEqual({ min: 5, max: 10 });
    expect(TN.cpm.value).toEqual({ min: 1, max: 4 });
    expect(TN.testDays.value).toEqual({ min: 3, max: 5 });
    for (const param of [TN.costPerCreativePerDay, TN.cpm, TN.testDays]) {
      expect(param.status).toBe("hypothesis");
      expect(param.sources).toEqual([
        { ref: "règle terrain Seddik, 06/12/2026", observedAt: "2026-12-06" },
      ]);
      expect(param.note.length).toBeGreaterThan(10);
    }
    expect(TN.cpm.note).toContain("qualité de la créa");
  });
});

describe("budget → nombre de créas", () => {
  it("20 $/jour : 2 à 4 créas, 2 conseillées, 2 angles, test de 60 à 100 $", () => {
    const plan = daily(20);
    expect(plan.creatives).toEqual({ min: 2, max: 4 });
    expect(plan.recommendedCreatives).toBe(2);
    expect(plan.strategy).toBe("few_angles");
    expect(plan.underfunded).toBe(false);
    expect(plan.testDays).toEqual({ min: 3, max: 5 });
    expect(plan.testBudgetUsd).toEqual({ min: 60, max: 100 });
    expect(plan.impressionsPerDay).toEqual({ min: 5000, max: 20000 });
  });

  it("la stratégie suit ce que le budget permet : 1 angle, quelques angles, portefeuille", () => {
    expect(daily(10).strategy).toBe("single_angle");
    expect(daily(30).strategy).toBe("few_angles");
    expect(daily(40).strategy).toBe("portfolio");
    expect(daily(100).creatives).toEqual({ min: 10, max: 20 });
  });

  it("entre 5 et 10 $ : 1 créa possible, sans alerte", () => {
    const plan = daily(7);
    expect(plan.creatives).toEqual({ min: 0, max: 1 });
    expect(plan.recommendedCreatives).toBe(1);
    expect(plan.underfunded).toBe(false);
    expect(describeBudgetPlan(plan)[0]).toContain("tester 1 créa à la fois");
  });

  it("sous le coût minimal d'une créa : 1 créa, mais on prévient honnêtement", () => {
    const plan = daily(3);
    expect(plan.underfunded).toBe(true);
    expect(plan.recommendedCreatives).toBe(1);
    expect(describeBudgetPlan(plan)[0]).toContain("lents et peu fiables");
  });

  it("le plan est une hypothèse sourcée, jamais un fait", () => {
    const marked = planAdsBudget({ kind: "daily", usdPerDay: 20 }, TN, NOW);
    expect(marked.status).toBe("hypothesis");
    expect(marked.producedAt).toBe(NOW);
    expect(marked.sources.map((source) => source.ref)).toEqual([
      "règle terrain Seddik, 06/12/2026",
    ]);
  });

  it("explique le plan en clair, en dollars, sans promesse de résultat", () => {
    const text = describeBudgetPlan(daily(20)).join(" ");
    expect(text).toContain(`Avec ${formatUsd(20)} par jour, vous pouvez tester entre 2 et 4 créas`);
    expect(text).toContain("Nous conseillons 2 créas");
    expect(text).toContain(`entre ${formatUsd(60)} et ${formatUsd(100)}`);
    expect(text).toContain("pas une promesse de résultat");
    expect(text).not.toMatch(/TND|DT\b|gagnant/);
  });
});

describe("sans budget", () => {
  it("ne bloque pas : livre le gratuit et explique que le test est impossible", () => {
    const plan = planAdsBudget({ kind: "none" }, TN, NOW).value;
    expect(plan).toEqual({
      kind: "no_budget",
      perCreativeUsdPerDay: { min: 5, max: 10 },
      testDays: { min: 3, max: 5 },
    });
    const text = describeBudgetPlan(plan).join(" ");
    expect(text).toContain("résultat gratuit");
    expect(text).toContain("sans la diffuser");
  });
});

describe("réponse du client", () => {
  it("schéma strict : montant positif en $, ou aucun budget", () => {
    expect(adsBudgetAnswerSchema.safeParse({ kind: "daily", usdPerDay: 20 }).success).toBe(true);
    expect(adsBudgetAnswerSchema.safeParse({ kind: "none" }).success).toBe(true);
    for (const bad of [
      { kind: "daily", usdPerDay: 0 },
      { kind: "daily", usdPerDay: -5 },
      { kind: "daily", usdPerDay: Number.POSITIVE_INFINITY },
      { kind: "daily", usdPerDay: 20, currency: "TND" },
      { kind: "none", usdPerDay: 20 },
      { kind: "weekly", usdPerDay: 20 },
    ]) {
      expect(adsBudgetAnswerSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("options : le client choisit son montant, chacune dit ce qu'elle permet, aucune n'est imposée", () => {
    const options = budgetOptions(TN);
    expect(options.map((option) => option.label)).toEqual([
      `${formatUsd(10)} par jour`,
      `${formatUsd(20)} par jour`,
      `${formatUsd(30)} par jour`,
      `${formatUsd(50)} par jour`,
      `${formatUsd(100)} par jour`,
      "Pas de budget pour l'instant",
    ]);
    expect(options[1]?.allows).toBe("2 à 4 créas à la fois");
    expect(options.at(-1)?.answer).toEqual({ kind: "none" });
    for (const option of options) {
      expect(adsBudgetAnswerSchema.safeParse(option.answer).success).toBe(true);
    }
  });
});

describe("paramètres réglés par l'administrateur", () => {
  it("le calcul suit le réglage, qui reste une hypothèse signée et datée", () => {
    const pack = overrideAdsParam(
      TN_MARKET,
      "costPerCreativePerDay",
      { min: 8, max: 12 },
      "admin-1",
      NOW,
    );
    expect(pack.ads.costPerCreativePerDay.status).toBe("hypothesis");
    expect(pack.ads.costPerCreativePerDay.sources).toEqual([
      { ref: "réglage administrateur admin-1", observedAt: NOW },
    ]);
    expect(daily(24, pack.ads).creatives).toEqual({ min: 2, max: 3 });
    expect(TN_MARKET.ads.costPerCreativePerDay.value).toEqual({ min: 5, max: 10 });
  });

  it("refuse une fourchette incohérente ou une durée en jours non entiers", () => {
    expect(() => overrideAdsParam(TN_MARKET, "cpm", { min: 5, max: 2 }, "a", NOW)).toThrow();
    expect(() => overrideAdsParam(TN_MARKET, "cpm", { min: 0, max: 2 }, "a", NOW)).toThrow();
    expect(() => overrideAdsParam(TN_MARKET, "testDays", { min: 2.5, max: 4 }, "a", NOW)).toThrow(
      /jours entiers/,
    );
  });
});

describe("glossaire pour le commerçant", () => {
  it("explique CPM, créas en parallèle, durée et budget de test, avec un exemple chiffré", () => {
    const glossary = adsGlossary(TN);
    expect(glossary.map((entry) => entry.id)).toEqual([
      "cpm",
      "creatives_in_parallel",
      "test_duration",
      "test_budget",
    ]);
    for (const entry of glossary) {
      expect(entry.explanation.length).toBeGreaterThan(40);
      expect(entry.example.length).toBeGreaterThan(30);
    }
    const byId = Object.fromEntries(glossary.map((entry) => [entry.id, entry]));
    expect(byId.cpm?.example).toContain(`5${NBSP}000`);
    expect(byId.cpm?.example).toContain(`20${NBSP}000`);
    expect(byId.creatives_in_parallel?.example).toContain(`2 créas à ${formatUsd(10)}`);
    expect(byId.test_duration?.example).toContain("jeudi au plus tôt (3 jours)");
    expect(byId.test_duration?.example).toContain("samedi (5 jours)");
  });

  it("les exemples suivent les paramètres réglés", () => {
    const pack = overrideAdsParam(TN_MARKET, "cpm", { min: 2, max: 5 }, "admin-1", NOW);
    const cpm = adsGlossary(pack.ads).find((entry) => entry.id === "cpm");
    expect(cpm?.explanation).toContain(`${formatUsd(2)} à ${formatUsd(5)}`);
    expect(cpm?.example).toContain(`4${NBSP}000`);
  });
});
