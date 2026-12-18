import { formatCount, formatUsd, planAdsBudget } from "./budget.js";
import type { AdsMarketParams } from "./types.js";

/**
 * Notions publicitaires expliquées au commerçant, chacune avec un exemple chiffré. Les chiffres
 * sont calculés avec les paramètres du marché (jamais écrits à la main) : si l'administrateur les
 * règle autrement, les exemples suivent.
 */
export interface GlossaryEntry {
  readonly id: "cpm" | "creatives_in_parallel" | "test_duration" | "test_budget";
  readonly term: string;
  readonly explanation: string;
  readonly example: string;
}

/** Budget des exemples : un exemple, pas une recommandation. */
const EXAMPLE_BUDGET_USD = 20;

const DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

function dayAfterMonday(days: number): string {
  return DAYS[days % 7] ?? "";
}

export function adsGlossary(params: AdsMarketParams): GlossaryEntry[] {
  const cpm = params.cpm.value;
  const cost = params.costPerCreativePerDay.value;
  const days = params.testDays.value;
  const budget = formatUsd(EXAMPLE_BUDGET_USD);
  const plan = planAdsBudget(
    { kind: "daily", usdPerDay: EXAMPLE_BUDGET_USD },
    params,
    "1970-01-01T00:00:00.000Z",
  ).value;
  const creatives = plan.kind === "daily" ? plan.creatives : { min: 1, max: 1 };

  return [
    {
      id: "cpm",
      term: "CPM (coût pour 1 000 affichages)",
      explanation: `Ce que la plateforme vous fait payer pour montrer votre pub 1 000 fois. Ici, il tourne autour de ${formatUsd(cpm.min)} à ${formatUsd(cpm.max)}, selon la qualité de votre créa : une créa qui plaît coûte moins cher à afficher.`,
      example: `Avec ${budget} par jour : à ${formatUsd(cpm.max)} le CPM, votre pub est affichée environ ${formatCount((EXAMPLE_BUDGET_USD / cpm.max) * 1000)} fois ; à ${formatUsd(cpm.min)}, environ ${formatCount((EXAMPLE_BUDGET_USD / cpm.min) * 1000)} fois. Même budget, beaucoup plus d'affichages avec une meilleure créa.`,
    },
    {
      id: "creatives_in_parallel",
      term: "Créas en parallèle",
      explanation: `Le nombre de pubs différentes que vous diffusez en même temps pour les comparer. Chaque créa a besoin de son propre budget (environ ${formatUsd(cost.min)} à ${formatUsd(cost.max)} par jour) pour être jugée : plus votre budget est grand, plus vous pouvez en tester à la fois.`,
      example: `Avec ${budget} par jour : ${creatives.min} créa${creatives.min > 1 ? "s" : ""} à ${formatUsd(EXAMPLE_BUDGET_USD / Math.max(1, creatives.min))} chacune, ou jusqu'à ${creatives.max} créas à ${formatUsd(EXAMPLE_BUDGET_USD / Math.max(1, creatives.max))} chacune.`,
    },
    {
      id: "test_duration",
      term: "Durée de test",
      explanation:
        "Le temps à laisser tourner les pubs avant de les juger. Les premiers jours, les résultats bougent beaucoup : juger trop tôt, c'est risquer d'arrêter une bonne créa.",
      example: `Vous lancez vos créas lundi : comparez-les ${dayAfterMonday(days.min)} au plus tôt (${days.min} jours), idéalement ${dayAfterMonday(days.max)} (${days.max} jours).`,
    },
    {
      id: "test_budget",
      term: "Budget de test",
      explanation:
        "Ce que coûte le test complet : le budget par jour multiplié par le nombre de jours.",
      example: `${budget} par jour pendant ${days.min} à ${days.max} jours : entre ${formatUsd(EXAMPLE_BUDGET_USD * days.min)} et ${formatUsd(EXAMPLE_BUDGET_USD * days.max)} pour le test.`,
    },
  ];
}
