import type { BriefTopic } from "../discovery.js";

/**
 * Bibliothèque créative DERJA : formules de copy, leviers psychologiques, tons, niveaux de conscience.
 *
 * Règles :
 *  - textes rédigés par nous (les idées sont libres, les rédactions de tiers ne sont pas copiées) ;
 *  - origine du concept citée seulement quand elle est sûre, sinon `null` (jamais inventée) ;
 *  - une entrée n'est utilisée (génération, chat de découverte, MCP) qu'une fois VALIDÉE par Seddik ;
 *  - chaque entrée déclare ce qu'elle exige du brief : sans ces appuis, elle n'est pas proposée.
 */

export const LIBRARY_KINDS = ["framework", "lever", "tone", "awareness"] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

/**
 * Faits qu'un levier exige et que seul le client peut confirmer explicitement (pas en un clic).
 * Tant que le chat de découverte ne les recueille pas, les leviers qui en dépendent restent indisponibles.
 */
export const CONFIRMED_FACTS = [
  "real_deadline",
  "real_stock_limit",
  "verifiable_reviews",
  "expert_endorsement",
  "real_guarantee",
] as const;
export type ConfirmedFact = (typeof CONFIRMED_FACTS)[number];

export const CONFIRMED_FACT_LABELS: Readonly<Record<ConfirmedFact, string>> = {
  real_deadline: "une date de fin d'offre réelle",
  real_stock_limit: "un stock réellement limité",
  verifiable_reviews: "des avis clients vérifiables",
  expert_endorsement: "une recommandation d'expert réelle et autorisée",
  real_guarantee: "une garantie ou une condition de retour réelle",
};

export type Requirement =
  /** Au moins un de ces thèmes du brief doit être connu (lu sur la page ou donné par le client). */
  | { readonly kind: "topic_known"; readonly topics: readonly BriefTopic[] }
  /** Fait confirmé explicitement par le client. */
  | { readonly kind: "confirmed_fact"; readonly fact: ConfirmedFact };

export interface ConceptOrigin {
  readonly author: string;
  readonly work: string;
  readonly year: number;
}

export type LibraryReviewStatus = "draft" | "validated" | "rejected";

export interface LibraryReview {
  readonly status: LibraryReviewStatus;
  /** Qui a validé ou rejeté (Seddik pour l'instant). */
  readonly by: string | null;
  /** Date ISO de la décision. */
  readonly at: string | null;
}

export interface LibraryExampleLine {
  /** Étape de la formule, ou rôle de la phrase (« Accroche », « Preuve »…). */
  readonly label: string;
  readonly text: string;
}

/**
 * Exemple concret pour un commerçant qui ne connaît pas la méthode. Il s'appuie sur un brief FICTIF
 * affiché avec lui, et n'utilise rien d'autre que ce brief : aucun fait, chiffre ni claim inventé.
 */
export interface LibraryExample {
  /** Ce que contient le brief fictif : l'exemple n'utilise rien d'autre. */
  readonly brief: string;
  readonly lines: readonly LibraryExampleLine[];
  /** Ce qu'il ne faut PAS écrire, et pourquoi (leviers surtout). */
  readonly dont?: { readonly text: string; readonly why: string };
}

interface EntryBase {
  /** Identifiant stable, ex. "framework.aida". */
  readonly id: string;
  readonly kind: LibraryKind;
  readonly label: string;
  readonly summary: string;
  /** La méthode en mots simples, pour un commerçant qui n'a jamais fait de marketing. */
  readonly explanation: string;
  readonly example: LibraryExample;
  readonly whenToUse: readonly string[];
  readonly avoidWhen: readonly string[];
  readonly requires: readonly Requirement[];
  /** Garde-fous de conformité et d'honnêteté propres à l'entrée. */
  readonly guardrails: readonly string[];
  readonly origin: ConceptOrigin | null;
  readonly draftedBy: string;
  readonly draftedAt: string;
  readonly review: LibraryReview;
}

export interface FrameworkStep {
  readonly key: string;
  readonly label: string;
  readonly purpose: string;
}

/** Formule de copy : une suite d'étapes, qui structure le hook et le mini-script. */
export interface Framework extends EntryBase {
  readonly kind: "framework";
  readonly steps: readonly FrameworkStep[];
}

/** Levier psychologique : une raison d'agir maintenant, à n'utiliser qu'avec un appui réel. */
export interface Lever extends EntryBase {
  readonly kind: "lever";
  /** Risque si le levier est mal employé (fausse urgence, faux avis…). */
  readonly risk: "low" | "medium" | "high";
}

export interface Tone extends EntryBase {
  readonly kind: "tone";
  readonly do: readonly string[];
  readonly dont: readonly string[];
}

/** Niveau de conscience du prospect : il dicte par où commencer le message. */
export interface AwarenessLevel extends EntryBase {
  readonly kind: "awareness";
  readonly order: number;
  /** Formules adaptées à ce niveau (identifiants de la bibliothèque). */
  readonly suggestedFrameworks: readonly string[];
}

export type LibraryEntry = Framework | Lever | Tone | AwarenessLevel;

/** Rédaction initiale : brouillon à valider, jamais servi tel quel. */
export const DRAFT = {
  draftedBy: "Claude (rédaction), à valider par Seddik",
  draftedAt: "2026-12-06",
  review: { status: "draft", by: null, at: null },
} as const satisfies Pick<EntryBase, "draftedBy" | "draftedAt" | "review">;
