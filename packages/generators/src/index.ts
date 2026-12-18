/**
 * Interface CreativeGenerator (studio image/vidéo). Préparée seulement : aucun fournisseur branché.
 * Catalogue, versions et prix ne sont JAMAIS inventés : ils viennent de la config fournisseur vérifiée.
 */
export type MediaKind = "image" | "video";

export interface GenerationRequest {
  readonly tenantId: string;
  readonly kind: MediaKind;
  readonly model: string;
  readonly prompt: string;
  readonly settings: Readonly<Record<string, string | number | boolean>>;
  /** Clé d'idempotence : un même job ne doit jamais être débité deux fois. */
  readonly idempotencyKey: string;
}

export interface CostEstimate {
  readonly credits: number;
  /** Coût fournisseur estimé, si connu. Sinon `undefined` (ne pas inventer). */
  readonly providerCostUsd?: number;
}

export type GenerationStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface GenerationResult {
  readonly jobId: string;
  readonly status: GenerationStatus;
  /** Clés R2 des assets copiés (jamais l'URL fournisseur brute). */
  readonly assetKeys: readonly string[];
  readonly error?: string;
}

export interface CreativeGenerator {
  readonly providerId: string;
  supports(kind: MediaKind, model: string): boolean;
  estimate(request: GenerationRequest): Promise<CostEstimate>;
  submit(request: GenerationRequest): Promise<{ readonly jobId: string }>;
  status(jobId: string): Promise<GenerationResult>;
}
