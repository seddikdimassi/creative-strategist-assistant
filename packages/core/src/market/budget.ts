import { z } from "zod";
import type { Marked, SourceRef } from "../epistemic.js";
import {
  ADS_PARAM_KEYS,
  type AdsMarketParams,
  type AdsParamKey,
  type MarketPack,
  type Range,
} from "./types.js";

/**
 * Budget publicitaire quotidien. C'est le client qui le choisit : lui seul connaît son budget.
 * DERJA recommande ensuite ce qu'il peut faire avec, à partir des paramètres du pack marché.
 */

/** Réponse du client : un montant quotidien en $, ou pas de budget pour l'instant. */
export const adsBudgetAnswerSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("none") }),
  z.strictObject({
    kind: z.literal("daily"),
    usdPerDay: z.number().positive().max(100_000),
  }),
]);
export type AdsBudgetAnswer = z.infer<typeof adsBudgetAnswerSchema>;

/**
 * Stratégie conseillée, déduite du nombre de créas que le budget permet de tester en même temps :
 *  - `single_angle` : 1 créa, sur l'angle le plus sûr ;
 *  - `few_angles`   : 2 ou 3 créas, chacune sur un angle différent, avec un plan de test ;
 *  - `portfolio`    : 4 créas ou plus, réparties entre angles et sous-angles, renouvelées au fil des résultats.
 */
export type AdsStrategy = "single_angle" | "few_angles" | "portfolio";

export type AdsBudgetPlan =
  | {
      readonly kind: "no_budget";
      /** Ce qu'il faudrait pour un premier test d'une créa. */
      readonly perCreativeUsdPerDay: Range;
      readonly testDays: Range;
    }
  | {
      readonly kind: "daily";
      readonly usdPerDay: number;
      /** Créas testables en même temps : budget ÷ coût par créa (fourchette). */
      readonly creatives: Range;
      /** Conseil prudent : chaque créa reçoit le haut de la fourchette de coût. Au moins 1. */
      readonly recommendedCreatives: number;
      /** Budget inférieur au coût minimal d'une créa : test possible mais lent et peu fiable. */
      readonly underfunded: boolean;
      readonly strategy: AdsStrategy;
      readonly testDays: Range;
      /** Coût total du test : budget quotidien × durée. */
      readonly testBudgetUsd: Range;
      /** Affichages estimés par jour : budget ÷ CPM × 1 000. */
      readonly impressionsPerDay: Range;
    };

function strategyFor(creatives: number): AdsStrategy {
  if (creatives <= 1) return "single_angle";
  return creatives <= 3 ? "few_angles" : "portfolio";
}

function uniqueSources(params: AdsMarketParams): SourceRef[] {
  const all = ADS_PARAM_KEYS.flatMap((key) => params[key].sources);
  return all.filter(
    (source, index) =>
      all.findIndex(
        (other) => other.ref === source.ref && other.observedAt === source.observedAt,
      ) === index,
  );
}

/**
 * Plan de budget, marqué `hypothesis` : il découle de règles terrain, pas de performances
 * mesurées. Il ne désigne jamais de gagnant ; il dit combien de créas tester et combien de temps.
 */
export function planAdsBudget(
  answer: AdsBudgetAnswer,
  params: AdsMarketParams,
  now: string,
): Marked<AdsBudgetPlan> {
  const cost = params.costPerCreativePerDay.value;
  const testDays = params.testDays.value;
  const confidence = Math.min(...ADS_PARAM_KEYS.map((key) => params[key].confidence));
  const mark = (value: AdsBudgetPlan): Marked<AdsBudgetPlan> => ({
    value,
    status: "hypothesis",
    sources: uniqueSources(params),
    confidence,
    producedAt: now,
  });

  if (answer.kind === "none") {
    return mark({ kind: "no_budget", perCreativeUsdPerDay: cost, testDays });
  }

  const budget = answer.usdPerDay;
  const creatives = { min: Math.floor(budget / cost.max), max: Math.floor(budget / cost.min) };
  const recommendedCreatives = Math.max(1, creatives.min);
  const cpm = params.cpm.value;
  return mark({
    kind: "daily",
    usdPerDay: budget,
    creatives,
    recommendedCreatives,
    underfunded: budget < cost.min,
    strategy: strategyFor(recommendedCreatives),
    testDays,
    testBudgetUsd: { min: budget * testDays.min, max: budget * testDays.max },
    impressionsPerDay: {
      min: Math.round((budget / cpm.max) * 1000),
      max: Math.round((budget / cpm.min) * 1000),
    },
  });
}

// --- Affichage en clair -------------------------------------------------------------------------

/** Espace insécable : un montant ou un nombre ne se coupe pas en fin de ligne. */
export const NBSP = String.fromCharCode(0xa0);

/** Nombre entier, milliers séparés à la française : « 10 000 ». */
export function formatCount(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/** Montant en dollars, à la française : « 20 $ », « 7,50 $ ». */
export function formatUsd(amount: number): string {
  const text = Number.isInteger(amount) ? formatCount(amount) : amount.toFixed(2).replace(".", ",");
  return `${text}${NBSP}$`;
}

function rangeText(range: Range, format: (value: number) => string): string {
  return range.min === range.max
    ? format(range.min)
    : `entre ${format(range.min)} et ${format(range.max)}`;
}

function creativesText(count: number): string {
  return `${count} créa${count > 1 ? "s" : ""}`;
}

const STRATEGY_TEXT: Readonly<Record<AdsStrategy, (creatives: number) => string>> = {
  single_angle: () =>
    "On mise sur un seul angle, le plus sûr d'après votre page, pour ne pas disperser le budget.",
  few_angles: (creatives) =>
    `On teste ${creatives} angles différents en même temps, puis on garde ce qui marche le mieux.`,
  portfolio: () =>
    "On répartit les créas entre plusieurs angles et sous-angles, et on remplace régulièrement celles qui s'essoufflent.",
};

/** Le plan expliqué au commerçant, phrase par phrase. */
export function describeBudgetPlan(plan: AdsBudgetPlan): string[] {
  if (plan.kind === "no_budget") {
    return [
      "Sans budget publicitaire, vous recevez quand même votre résultat gratuit.",
      `Mais on ne peut pas savoir quelle créa marche sans la diffuser : pour tester une créa, comptez ${rangeText(plan.perCreativeUsdPerDay, formatUsd)} par jour, pendant ${plan.testDays.min} à ${plan.testDays.max} jours.`,
    ];
  }

  const lines: string[] = [];
  if (plan.underfunded) {
    lines.push(
      `Avec ${formatUsd(plan.usdPerDay)} par jour, une créa reçoit trop peu d'affichages pour être jugée en ${plan.testDays.min} à ${plan.testDays.max} jours. Vous pouvez lancer 1 créa, mais les résultats seront lents et peu fiables.`,
    );
  } else {
    const per = plan.usdPerDay / plan.recommendedCreatives;
    const possible = { min: Math.max(1, plan.creatives.min), max: plan.creatives.max };
    lines.push(
      possible.max === 1
        ? `Avec ${formatUsd(plan.usdPerDay)} par jour, vous pouvez tester 1 créa à la fois.`
        : `Avec ${formatUsd(plan.usdPerDay)} par jour, vous pouvez tester ${rangeText(possible, String)} créas en même temps.`,
      `Nous conseillons ${creativesText(plan.recommendedCreatives)}, pour que chacune ait assez de budget (environ ${formatUsd(Math.round(per * 100) / 100)} par jour).`,
    );
  }
  lines.push(
    STRATEGY_TEXT[plan.strategy](plan.recommendedCreatives),
    `Laissez tourner ${plan.testDays.min} à ${plan.testDays.max} jours avant de juger quelle créa marche le mieux : le test coûte ${rangeText(plan.testBudgetUsd, formatUsd)} au total.`,
    `Votre pub serait affichée ${rangeText(plan.impressionsPerDay, formatCount)} fois par jour : plus la créa plaît, moins chaque affichage coûte.`,
    "Ces chiffres sont des estimations tirées de règles terrain, pas une promesse de résultat.",
  );
  return lines;
}

// --- Options proposées au client ----------------------------------------------------------------

export interface BudgetOption {
  readonly id: string;
  readonly label: string;
  readonly answer: AdsBudgetAnswer;
  /** Ce que ce budget permet, en clair. */
  readonly allows: string;
}

/** Multiples du coût maximal d'une créa : 1, 2, 3, 5 et 10 créas bien financées. */
const OPTION_MULTIPLES = [1, 2, 3, 5, 10] as const;

/**
 * Montants proposés au client (en plus d'une saisie libre). Aucun n'est « recommandé » : c'est son
 * budget. Chaque option dit ce qu'elle permet, calculé avec les paramètres du marché.
 */
export function budgetOptions(params: AdsMarketParams): BudgetOption[] {
  const options: BudgetOption[] = OPTION_MULTIPLES.map((multiple) => {
    const usdPerDay = params.costPerCreativePerDay.value.max * multiple;
    const answer: AdsBudgetAnswer = { kind: "daily", usdPerDay };
    const plan = planAdsBudget(answer, params, "1970-01-01T00:00:00.000Z").value;
    const creatives = plan.kind === "daily" ? plan.creatives : { min: 0, max: 0 };
    return {
      id: `budget.daily.${usdPerDay}`,
      label: `${formatUsd(usdPerDay)} par jour`,
      answer,
      allows:
        creatives.min === creatives.max
          ? `${creativesText(creatives.min)} à la fois`
          : `${creatives.min} à ${creatives.max} créas à la fois`,
    };
  });
  options.push({
    id: "budget.none",
    label: "Pas de budget pour l'instant",
    answer: { kind: "none" },
    allows: "Le résultat gratuit, sans test publicitaire",
  });
  return options;
}

// --- Réglage par l'administrateur ---------------------------------------------------------------

const rangeSchema = z
  .strictObject({ min: z.number().positive(), max: z.number().positive() })
  .refine((range) => range.min <= range.max, "Le minimum dépasse le maximum.");

/**
 * Remplace un paramètre du pack par un réglage d'administrateur. Il reste une `hypothesis` (ce n'est
 * pas une mesure), mais sa source devient le réglage, daté et signé.
 */
export function overrideAdsParam(
  pack: MarketPack,
  key: AdsParamKey,
  value: Range,
  by: string,
  at: string,
): MarketPack {
  const range = rangeSchema.parse(value);
  if (key === "testDays" && !(Number.isInteger(range.min) && Number.isInteger(range.max))) {
    throw new Error("La durée de test se compte en jours entiers.");
  }
  return {
    ...pack,
    ads: {
      ...pack.ads,
      [key]: {
        ...pack.ads[key],
        value: range,
        status: "hypothesis",
        sources: [{ ref: `réglage administrateur ${by}`, observedAt: at }],
        producedAt: at,
      },
    },
  };
}
