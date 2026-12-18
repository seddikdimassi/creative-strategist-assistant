/** Statut épistémique obligatoire sur chaque résultat exposé (voir les règles du projet, README.md). */
export const EPISTEMIC_STATUSES = ["fact", "claim", "inference", "hypothesis", "unknown"] as const;
export type EpistemicStatus = (typeof EPISTEMIC_STATUSES)[number];

export interface SourceRef {
  /** URL, identifiant de snapshot ou référence de corpus. */
  readonly ref: string;
  /** Date ISO 8601 d'observation de la source. */
  readonly observedAt: string;
  readonly license?: string;
}

/** Enveloppe d'un résultat : valeur + statut + source + date + confiance. */
export interface Marked<T> {
  readonly value: T;
  readonly status: EpistemicStatus;
  readonly sources: readonly SourceRef[];
  /** Confiance entre 0 et 1. */
  readonly confidence: number;
  readonly producedAt: string;
}
