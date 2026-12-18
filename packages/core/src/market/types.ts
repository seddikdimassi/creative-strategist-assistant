import type { Marked } from "../epistemic.js";

/**
 * Pack marché : les paramètres publicitaires propres à un pays (coûts Meta, durée de test…).
 * Ils ne sont jamais codés en dur dans la logique : un nouveau pays = un nouveau pack.
 * Montants en dollars : DERJA affiche ses propres montants en $ (décision du 06/12/2026).
 */

export interface Range {
  readonly min: number;
  readonly max: number;
}

/** Paramètre de marché : une fourchette marquée (statut, source, date, confiance) et expliquée. */
export type MarketParam = Marked<Range> & {
  /** Ce que le paramètre veut dire, en clair. */
  readonly note: string;
};

export const ADS_PARAM_KEYS = ["costPerCreativePerDay", "cpm", "testDays"] as const;
export type AdsParamKey = (typeof ADS_PARAM_KEYS)[number];

export interface AdsMarketParams {
  readonly currency: "USD";
  /** Budget quotidien à donner à chaque créa pour pouvoir la juger, en $. */
  readonly costPerCreativePerDay: MarketParam;
  /** Coût pour 1 000 affichages, en $ ; dépend de la qualité de la créa. */
  readonly cpm: MarketParam;
  /** Jours à laisser tourner les créas avant de les comparer. */
  readonly testDays: MarketParam;
}

export interface MarketPack {
  /** Identifiant stable, ex. "tn". */
  readonly id: string;
  readonly country: string;
  /** Language Packs utilisés sur ce marché. */
  readonly languagePackIds: readonly string[];
  /** Régions proposées en cases à cocher pour décrire la cible (libellés d'interface). */
  readonly audienceRegions: readonly string[];
  readonly ads: AdsMarketParams;
}
