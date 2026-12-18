import { RESULT_KEYS, type ResultKey, type ResultsDraft } from "./types.js";

/**
 * Résultats lus en paiement à la livraison : une commande n'est pas une vente. On compare le coût
 * par commande au Break Even (le coût maximal qu'une commande peut supporter), et on ne désigne
 * jamais de gagnant.
 */

/** Marge autour du Break Even où l'on ne conclut ni dans un sens ni dans l'autre (repère du PRD v2). */
export const BREAK_EVEN_BAND = 0.15;

export const emptyResults = (): ResultsDraft => ({
  spend: "",
  orders: "",
  confirmed: "",
  delivered: "",
  margin: "",
});

/** « 12,5 » → 12.5. `null` si vide, illisible ou négatif. */
export function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/\s/g, "").replace(",", ".");
  if (cleaned === "" || !/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export type CodVerdict = "insufficient" | "under" | "around" | "above";

/** Saisie incohérente : on le dit au lieu de calculer n'importe quoi. */
export type CodIssue = "confirmed_over_orders" | "delivered_over_confirmed";

export interface CodReading {
  readonly values: Readonly<Record<ResultKey, number | null>>;
  /** Dépense ÷ commandes. */
  readonly costPerOrder: number | null;
  /** Marge × taux de confirmation × taux de livraison. */
  readonly breakEven: number | null;
  /** Confirmées ÷ commandes, entre 0 et 1. */
  readonly confirmationRate: number | null;
  /** Livrées ÷ confirmées, entre 0 et 1. */
  readonly deliveryRate: number | null;
  /** Dépense ÷ livrées. */
  readonly costPerDelivered: number | null;
  readonly verdict: CodVerdict;
  readonly issue: CodIssue | null;
}

const ratio = (top: number | null, bottom: number | null): number | null =>
  top !== null && bottom !== null && bottom > 0 ? top / bottom : null;

export function readCod(draft: ResultsDraft): CodReading {
  const values = Object.fromEntries(
    RESULT_KEYS.map((key) => [key, parseAmount(draft[key])]),
  ) as Record<ResultKey, number | null>;
  const { spend, orders, confirmed, delivered, margin } = values;

  const issue: CodIssue | null =
    orders !== null && confirmed !== null && confirmed > orders
      ? "confirmed_over_orders"
      : confirmed !== null && delivered !== null && delivered > confirmed
        ? "delivered_over_confirmed"
        : null;

  const costPerOrder = ratio(spend, orders);
  const confirmationRate = ratio(confirmed, orders);
  const deliveryRate = ratio(delivered, confirmed);
  const breakEven =
    margin !== null && confirmationRate !== null && deliveryRate !== null
      ? margin * confirmationRate * deliveryRate
      : null;

  let verdict: CodVerdict = "insufficient";
  if (issue === null && costPerOrder !== null && breakEven !== null && breakEven > 0) {
    const position = costPerOrder / breakEven;
    verdict =
      position <= 1 - BREAK_EVEN_BAND
        ? "under"
        : position <= 1 + BREAK_EVEN_BAND
          ? "around"
          : "above";
  }

  return {
    values,
    costPerOrder,
    breakEven,
    confirmationRate,
    deliveryRate,
    costPerDelivered: ratio(spend, delivered),
    verdict,
    issue,
  };
}
