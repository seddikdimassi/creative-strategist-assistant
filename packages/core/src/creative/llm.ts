import type { z } from "zod";

/**
 * Interface LLM indépendante du fournisseur. Le cœur ne connaît ni Claude ni aucun SDK :
 * un adaptateur (workers/api) choisit le modèle selon la tâche et traduit la requête.
 * Prévu : Haiku pour l'extraction, Sonnet pour les briefs créatifs.
 */
export type LlmTask = "extraction" | "creative_brief";

export interface LlmRequest<T> {
  readonly task: LlmTask;
  /** Instructions stables (mises en cache côté fournisseur) : jamais de date ni d'identifiant variable. */
  readonly system: string;
  /** Contenu propre à la requête (brief, contexte de langue). */
  readonly prompt: string;
  /** Schéma strict de la sortie attendue ; le fournisseur doit renvoyer une sortie qui le respecte. */
  readonly schema: z.ZodType<T>;
  readonly maxOutputTokens: number;
}

export interface LlmUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
}

export type LlmError =
  /** Le modèle a refusé de répondre (politique de sécurité). */
  | "refused"
  /** La sortie a été coupée par la limite de jetons. */
  | "truncated"
  /** La sortie ne respecte pas le schéma. */
  | "invalid_output"
  | "rate_limited"
  | "provider_error"
  /** Aucun fournisseur configuré (pas de clé). */
  | "not_configured";

export type LlmResult<T> =
  | {
      readonly ok: true;
      readonly output: T;
      readonly providerId: string;
      readonly model: string;
      readonly usage: LlmUsage;
    }
  | {
      readonly ok: false;
      readonly error: LlmError;
      readonly providerId: string;
      readonly model?: string;
      readonly usage?: LlmUsage;
      /** Détail technique sans contenu client ni secret, pour les journaux. */
      readonly detail?: string;
    };

export interface LlmProvider {
  readonly id: string;
  /** Vrai pour un fournisseur simulé : ses sorties ne sont jamais présentées comme réelles. */
  readonly simulated: boolean;
  complete<T>(request: LlmRequest<T>): Promise<LlmResult<T>>;
}

export const NO_USAGE: LlmUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};
