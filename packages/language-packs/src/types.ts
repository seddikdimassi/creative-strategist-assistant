/**
 * Contrat d'un Language Pack. La Derja tunisienne est le premier pack, jamais un cas codé en dur.
 * Aucune entrée du lexique n'est considérée valide avant revue humaine native (voir lexicon.ts).
 */

export type SourceKind = "text" | "parallel" | "audio" | "benchmark" | "model";

/**
 * Ce que la licence DÉCLARÉE par la source implique pour un SaaS commercial.
 *  - `permissive`     : usage commercial permis (attribution à conserver si la licence l'exige) ;
 *  - `share_alike`    : usage commercial permis, mais les dérivés doivent être partagés sous la même licence ;
 *  - `non_commercial` : usage commercial interdit ;
 *  - `no_license`     : aucune licence déclarée = tous droits réservés, inutilisable sans accord écrit ;
 *  - `unclear`        : licence inadaptée ou ambiguë pour ce type de ressource.
 */
export type SourceUsage =
  "permissive" | "share_alike" | "non_commercial" | "no_license" | "unclear";

/** Source d'origine d'un corpus agrégé. Sa licence n'est jamais supposée : `null` = non vérifiée. */
export interface UpstreamSource {
  readonly id: string;
  readonly url?: string;
  readonly lines?: number;
  readonly license: string | null;
}

export interface LanguagePackSource {
  readonly id: string;
  readonly title: string;
  readonly url?: string;
  readonly kind: SourceKind;
  /** Licence déclarée par la source (ex. "cc-by-sa-4.0"), ou `null` si aucune n'est déclarée. */
  readonly license: string | null;
  readonly usage: SourceUsage;
  /** Révision exacte observée (ex. SHA du dépôt), pour la reproductibilité et l'attribution. */
  readonly revision?: string;
  /** Date ISO de la vérification de la licence et de la révision. */
  readonly retrievedAt: string;
  /** Corpus agrégé : sources d'origine, dont les licences propres doivent être vérifiées une à une. */
  readonly upstream?: readonly UpstreamSource[];
  /** Décision explicite qui restreint l'usage de la source, quelle que soit sa licence. */
  readonly restriction?: SourceRestriction;
  readonly note?: string;
}

/**
 * Restriction décidée par l'équipe. `internal_evaluation` : la source sert seulement à évaluer
 * et tester en interne ; rien qui en dérive n'est servi aux clients (lexique, briefs, MCP).
 */
export interface SourceRestriction {
  readonly scope: "internal_evaluation";
  readonly decidedBy: string;
  /** Date ISO de la décision. */
  readonly decidedAt: string;
  readonly reason: string;
  /** Validation juridique de la décision, obligatoire avant ouverture aux clients. */
  readonly legalReview: "pending" | "done";
}

/**
 * Verdict d'usage en production (SaaS commercial) :
 *  - `ok`                  : utilisable ;
 *  - `ok_with_obligations` : utilisable sous conditions (attribution, partage à l'identique) ;
 *  - `needs_review`        : à faire valider (licence ambiguë ou sources d'origine non vérifiées) ;
 *  - `blocked`             : inutilisable en l'état.
 */
export type SourceVerdict = "ok" | "ok_with_obligations" | "needs_review" | "blocked";

export function sourceVerdict(source: LanguagePackSource): SourceVerdict {
  if (source.usage === "non_commercial" || source.usage === "no_license") return "blocked";
  if (source.usage === "unclear") return "needs_review";
  if (source.upstream?.some((origin) => origin.license === null)) return "needs_review";
  return source.usage === "share_alike" ? "ok_with_obligations" : "ok";
}

/**
 * Portée d'une source :
 *  - `client`              : peut alimenter ce qui est servi aux clients (lexique, briefs, MCP) ;
 *  - `internal_evaluation` : évaluation et tests internes seulement, jamais servie aux clients ;
 *  - `none`                : inutilisable, ou en attente d'une décision.
 *
 * Le lexique servi aux clients est propriétaire (décision du 05/12/2026) : seules les sources
 * permissives sans source d'origine en attente l'alimentent. Le partage à l'identique (CC BY-SA)
 * imposerait de publier les dérivés sous la même licence, il est donc exclu côté client.
 */
export type SourceScope = "client" | "internal_evaluation" | "none";

export function sourceScope(source: LanguagePackSource): SourceScope {
  if (sourceVerdict(source) === "blocked") return "none";
  if (source.restriction) return source.restriction.scope;
  return sourceVerdict(source) === "ok" ? "client" : "none";
}

/** Vrai si un contenu dérivé de cette source peut être montré à un client ou servi par MCP. */
export function isClientServable(source: LanguagePackSource): boolean {
  return sourceScope(source) === "client";
}

export interface LanguagePack {
  /** Identifiant stable, ex. "tn-derja". */
  readonly id: string;
  readonly country: string;
  readonly regions: readonly string[];
  readonly scripts: readonly ("arabic" | "latin" | "arabizi")[];
  readonly registers: readonly string[];
  readonly sources: readonly LanguagePackSource[];
  readonly culturalTaboos: readonly string[];
  readonly reviewers: readonly string[];
}
