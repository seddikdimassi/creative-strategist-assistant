import type { SourceRef } from "../epistemic.js";
import type { MarketPack, MarketParam } from "./types.js";

const FIELD_RULE: SourceRef = {
  ref: "règle terrain Seddik, 06/12/2026",
  observedAt: "2026-12-06",
};

/** Règle terrain : une hypothèse, pas une mesure. À remplacer par des performances connectées. */
function fieldRule(min: number, max: number, note: string): MarketParam {
  return {
    value: { min, max },
    status: "hypothesis",
    sources: [FIELD_RULE],
    confidence: 0.5,
    producedAt: "2026-12-06T00:00:00.000Z",
    note,
  };
}

/** Marché tunisien, premier marché test. */
export const TN_MARKET: MarketPack = {
  id: "tn",
  country: "TN",
  languagePackIds: ["tn-derja"],
  // Liste de départ donnée par Seddik (correctif UX du 06/12/2026) ; « Autre » est ajouté par l'écran.
  audienceRegions: ["Tunis", "Sfax", "Sousse"],
  ads: {
    currency: "USD",
    costPerCreativePerDay: fieldRule(
      5,
      10,
      "Budget quotidien à donner à chaque créa pour pouvoir la juger.",
    ),
    cpm: fieldRule(
      1,
      4,
      "Coût pour 1 000 affichages ; il dépend de la qualité de la créa : une créa qui plaît coûte moins cher à afficher.",
    ),
    testDays: fieldRule(3, 5, "Jours à laisser tourner les créas avant de les comparer."),
  },
};
