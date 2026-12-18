import { formatCount } from "../market/budget.js";
import type { AdsMarketParams } from "../market/types.js";
import type { CreativeResult } from "./types.js";

/**
 * Learning Round : lecture de résultats saisis à la main.
 * Aucune référence de marché n'est inventée : on lit jusqu'où chaque créa est allée (attention,
 * intérêt, intention, conversion) et si le volume suffit pour dire quoi que ce soit. On ne désigne
 * jamais de gagnant : il faudrait des performances connectées et plus de volume.
 */

export type Signal = "insufficient" | "attention" | "interest" | "intention" | "conversion";

export const SIGNAL_LABELS: Readonly<Record<Signal, string>> = {
  insufficient: "Insuffisant",
  attention: "Attention",
  interest: "Intérêt",
  intention: "Intention",
  conversion: "Conversion",
};

/** Chaque signal expliqué en clair. */
export const SIGNAL_NOTES: Readonly<Record<Signal, string>> = {
  insufficient: "Pas assez de données pour lire quoi que ce soit.",
  attention: "On s'arrête sur la créa, sans aller plus loin.",
  interest: "On clique pour voir la page.",
  intention: "On ajoute au panier.",
  conversion: "On achète.",
};

export const EMPTY_RESULT: CreativeResult = {
  spendUsd: null,
  impressions: null,
  hookRate: null,
  ctr: null,
  addToCart: null,
  purchases: null,
};

export const RESULT_FIELDS: readonly {
  readonly key: keyof CreativeResult;
  readonly label: string;
  /** Le mot expliqué simplement, pour un commerçant. */
  readonly hint: string;
}[] = [
  { key: "spendUsd", label: "Dépense ($)", hint: "Ce que la créa a coûté." },
  { key: "impressions", label: "Affichages", hint: "Combien de fois elle a été montrée." },
  {
    key: "hookRate",
    label: "Vue de 3 s (%)",
    hint: "Sur 100 personnes, combien regardent plus de 3 secondes.",
  },
  { key: "ctr", label: "Taux de clic (%)", hint: "Sur 100 affichages, combien de clics." },
  { key: "addToCart", label: "Ajouts au panier", hint: "Nombre d'ajouts au panier." },
  { key: "purchases", label: "Achats", hint: "Nombre de commandes." },
];

/**
 * Affichages minimaux pour lire une créa : le budget minimal d'un test au coût par mille le plus
 * élevé du pack marché. Une hypothèse, comme ses paramètres.
 */
export function minImpressions(ads: AdsMarketParams): number {
  const minSpend = ads.costPerCreativePerDay.value.min * ads.testDays.value.min;
  return Math.round((minSpend / ads.cpm.value.max) * 1000);
}

export interface Reading {
  readonly id: string;
  readonly signal: Signal;
  readonly text: string;
}

const STAGES: readonly Signal[] = [
  "insufficient",
  "attention",
  "interest",
  "intention",
  "conversion",
];

function read(id: string, result: CreativeResult, floor: number): Reading {
  const impressions = result.impressions ?? 0;
  if (impressions < floor) {
    return {
      id,
      signal: "insufficient",
      text:
        result.impressions === null
          ? "Saisis au moins les affichages pour lire cette créa."
          : `${formatCount(impressions)} affichages : trop peu pour conclure (il en faut environ ${formatCount(floor)}, d'après la règle terrain). Laisse tourner.`,
    };
  }
  if ((result.purchases ?? 0) > 0) {
    return {
      id,
      signal: "conversion",
      text: `${result.purchases} achat${(result.purchases ?? 0) > 1 ? "s" : ""}. C'est le signal le plus fort, mais sur un si petit volume ce n'est pas encore une preuve.`,
    };
  }
  if ((result.addToCart ?? 0) > 0) {
    return {
      id,
      signal: "intention",
      text: "Des ajouts au panier, pas encore d'achat : l'angle intéresse, quelque chose bloque après.",
    };
  }
  if ((result.ctr ?? 0) > 0) {
    return {
      id,
      signal: "interest",
      text: "On clique, mais on n'ajoute pas au panier : la pub et la page ne racontent peut-être pas la même chose.",
    };
  }
  if ((result.hookRate ?? 0) > 0) {
    return {
      id,
      signal: "attention",
      text: "On regarde le début, mais on ne clique pas : le hook arrête, la suite ne convainc pas.",
    };
  }
  return { id, signal: "insufficient", text: "Aucun signal saisi au-delà des affichages." };
}

export interface LearningRound {
  readonly readings: readonly Reading[];
  /** La créa la plus avancée sur ce test. Ce n'est pas un gagnant. */
  readonly leadingId: string | null;
  readonly minImpressions: number;
  /** Toujours faux en phase 1 : pas de gagnant sans performances connectées et volume suffisant. */
  readonly winnerDeclared: false;
  readonly summary: string;
  /** Ce qu'il faut tester ensuite, déduit du signal le plus avancé. */
  readonly nextTest: string;
}

const NEXT_TEST: Readonly<Record<Signal, string>> = {
  conversion:
    "Décline cet angle : même promesse, deux nouveaux hooks. On vérifie que les achats se répètent.",
  intention:
    "L'angle intéresse, l'achat bloque : regarde ta page produit et ton offre avant de toucher à la créa.",
  interest:
    "Garde l'angle, et rapproche la page de la pub : même promesse, mêmes mots, même image en haut de page.",
  attention:
    "Garde le hook, change la preuve montrée juste après : c'est là que tu perds les gens.",
  insufficient:
    "Laisse tourner, ou donne plus de budget à chaque créa, avant de changer quoi que ce soit.",
};

/** Lit les résultats saisis, créa par créa, dans l'ordre du portfolio. */
export function readLearningRound(
  ids: readonly string[],
  results: Readonly<Record<string, CreativeResult>>,
  ads: AdsMarketParams,
): LearningRound {
  const floor = minImpressions(ads);
  const readings = ids.map((id) => read(id, results[id] ?? EMPTY_RESULT, floor));
  const value = (id: string, key: keyof CreativeResult): number => results[id]?.[key] ?? 0;
  const tieBreak: Readonly<Record<Signal, keyof CreativeResult>> = {
    conversion: "purchases",
    intention: "addToCart",
    interest: "ctr",
    attention: "hookRate",
    insufficient: "impressions",
  };
  const leading = readings
    .filter((reading) => reading.signal !== "insufficient")
    .sort(
      (a, b) =>
        STAGES.indexOf(b.signal) - STAGES.indexOf(a.signal) ||
        value(b.id, tieBreak[b.signal]) - value(a.id, tieBreak[a.signal]),
    )[0];
  return {
    readings,
    leadingId: leading?.id ?? null,
    minImpressions: floor,
    winnerDeclared: false,
    summary: leading
      ? "Une créa est en tête sur ce test. Ce n'est pas un gagnant : le volume est trop faible, et ces chiffres sont saisis à la main."
      : "Pas encore de signal lisible. C'est normal en début de test.",
    nextTest: NEXT_TEST[leading?.signal ?? "insufficient"],
  };
}
