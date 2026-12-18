import type { BriefOrigin, BriefTopic, DiscoveryState, ProductBrief } from "./discovery.js";
import { BRIEF_QUESTIONS, canRecommend } from "./discovery.js";
import type { Marked } from "./epistemic.js";

/**
 * Contrat entre le serveur MCP et l'API (appel RPC par service binding, jamais exposé sur Internet).
 * Le MCP ne lit aucune base : il présente une autorisation, l'API revérifie l'appartenance à l'espace
 * à chaque appel et ne renvoie que les données de cet espace.
 */

/** Ce que le jeton MCP porte : fixé au consentement, revérifié par l'API à chaque appel. */
export interface McpGrant {
  readonly userId: string;
  readonly tenantId: string;
}

export type McpErrorCode = "forbidden" | "not_found" | "invalid";

export type McpResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly code: McpErrorCode };

export interface McpBrandContext {
  readonly tenant: { readonly id: string; readonly name: string; readonly siteUrl: string | null };
}

export interface McpProductItem {
  readonly id: string;
  readonly url: string;
  readonly name: string | null;
  readonly briefVersion: number;
  readonly briefState: string;
  readonly updatedAt: string;
}

export interface McpBriefEntry {
  readonly topic: BriefTopic;
  readonly label: string;
  /** Confirmé par la page, par le client, ou inconnu. */
  readonly origin: BriefOrigin;
  /** Valeur marquée : statut épistémique, sources, date, confiance. */
  readonly answer: Marked<string | null>;
}

export interface McpProductUnderstanding {
  readonly productId: string;
  readonly url: string;
  readonly name: string | null;
  readonly brief: {
    readonly version: number;
    readonly state: DiscoveryState;
    readonly confirmedVersion: number | null;
    readonly confirmedAt: string | null;
    readonly updatedAt: string;
    /** Vrai seulement si la version courante est confirmée : sinon, aucune recommandation. */
    readonly recommendationsAllowed: boolean;
    readonly entries: readonly McpBriefEntry[];
  };
}

/** Méthodes RPC exposées par l'API au MCP. Toutes en lecture. */
export interface McpGateway {
  brandContext(grant: McpGrant): Promise<McpResult<McpBrandContext>>;
  listProducts(
    grant: McpGrant,
  ): Promise<McpResult<{ readonly products: readonly McpProductItem[] }>>;
  productUnderstanding(
    grant: McpGrant,
    productId: string,
  ): Promise<McpResult<McpProductUnderstanding>>;
}

/** Plafond de produits renvoyés en une fois (sorties limitées). */
export const MCP_MAX_PRODUCTS = 50;

/** Présentation du brief pour un client MCP : pure, sans accès aux données. */
export function presentBrief(brief: ProductBrief): McpProductUnderstanding["brief"] {
  return {
    version: brief.version,
    state: brief.state,
    confirmedVersion: brief.confirmedVersion,
    confirmedAt: brief.confirmedAt,
    updatedAt: brief.updatedAt,
    recommendationsAllowed: canRecommend(brief),
    entries: brief.entries.map((entry) => ({
      topic: entry.topic,
      label: BRIEF_QUESTIONS[entry.topic].label,
      origin: entry.origin,
      answer: entry.answer,
    })),
  };
}
