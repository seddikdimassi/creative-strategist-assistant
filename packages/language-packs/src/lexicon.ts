import { isClientServable, type LanguagePack, type LanguagePackSource } from "./types.js";

/**
 * Lexique PROPRIÉTAIRE d'un Language Pack (décision du 05/12/2026).
 *
 *  - Une entrée est d'abord `proposed`, puis `validated` ou `rejected` par un relecteur natif.
 *    Seules les entrées `validated` alimentent la génération et, plus tard, le MCP.
 *  - Validation à quatre yeux : la personne qui propose ne valide pas sa propre entrée.
 *  - Toute modification renvoie l'entrée en `proposed` : elle doit être relue à nouveau.
 *  - Provenance obligatoire, jamais inventée : contribution d'un relecteur natif, observation
 *    publique (avec l'adresse où l'expression a été vue) ou source sous licence servable aux
 *    clients. Une source réservée à l'évaluation interne (LINAGORA) est refusée.
 */

export const LEXICON_STATUSES = ["proposed", "validated", "rejected"] as const;
export type LexiconStatus = (typeof LEXICON_STATUSES)[number];

export const LEXICON_SECTORS = ["general", "cosmetics", "supplements"] as const;
export type LexiconSector = (typeof LEXICON_SECTORS)[number];

export const LEXICON_ORIGINS = [
  "native_contribution",
  "public_observation",
  "licensed_source",
] as const;
export type LexiconOrigin = (typeof LEXICON_ORIGINS)[number];

/** Seul un corpus de texte peut attester une expression (pas un modèle, un audio ou un banc d'essai). */
export const isLexiconSource = (source: LanguagePackSource): boolean =>
  isClientServable(source) && (source.kind === "text" || source.kind === "parallel");

export const LEXICON_LIMITS = {
  term: 120,
  meaningFr: 300,
  register: 40,
  example: 300,
  note: 500,
  url: 2000,
} as const;

/** Ce qu'un relecteur saisit. */
export interface LexiconDraft {
  readonly term: string;
  readonly script: LanguagePack["scripts"][number];
  readonly meaningFr: string;
  /** Registre (ex. défini par les relecteurs) ; `null` = non précisé. */
  readonly register: string | null;
  /** Régions du pack où l'expression est employée ; vide = tout le pays. */
  readonly regions: readonly string[];
  readonly sector: LexiconSector;
  /** Phrase d'exemple dans la langue du pack. */
  readonly example: string | null;
  readonly origin: LexiconOrigin;
  /** Obligatoire pour `licensed_source` : identifiant d'une source du pack. */
  readonly sourceId: string | null;
  /** Obligatoire pour `public_observation` : adresse où l'expression a été vue. */
  readonly evidenceUrl: string | null;
}

export interface LexiconEntry extends LexiconDraft {
  readonly id: string;
  readonly packId: string;
  /** Forme normalisée, pour repérer les doublons. */
  readonly normalized: string;
  readonly status: LexiconStatus;
  readonly version: number;
  readonly proposedBy: string;
  readonly reviewedBy: string | null;
  readonly reviewNote: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Forme de comparaison : Unicode NFC, minuscules, espaces réduits ; en arabe, sans voyelles brèves
 * (harakat) ni tatweel, qui ne changent pas le mot.
 */
export function normalizeTerm(term: string): string {
  return term.normalize("NFC").replace(/[ً-ْٰـ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export type LexiconDraftError =
  | "term_required"
  | "term_too_long"
  | "meaning_required"
  | "meaning_too_long"
  | "invalid_script"
  | "register_too_long"
  | "unknown_region"
  | "example_too_long"
  | "source_required"
  | "unknown_source"
  | "source_not_client_servable"
  | "source_not_textual"
  | "evidence_required"
  | "invalid_evidence_url";

const blankToNull = (value: string | null): string | null => {
  const trimmed = value?.replace(/\s+/g, " ").trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** Vérifie et nettoie une saisie ; renvoie la première erreur rencontrée. */
export function validateDraft(
  pack: LanguagePack,
  draft: LexiconDraft,
):
  | { readonly ok: true; readonly draft: LexiconDraft; readonly normalized: string }
  | { readonly ok: false; readonly error: LexiconDraftError } {
  const term = draft.term.replace(/\s+/g, " ").trim();
  const meaningFr = draft.meaningFr.replace(/\s+/g, " ").trim();
  const register = blankToNull(draft.register);
  const example = blankToNull(draft.example);
  if (term === "") return { ok: false, error: "term_required" };
  if (term.length > LEXICON_LIMITS.term) return { ok: false, error: "term_too_long" };
  if (meaningFr === "") return { ok: false, error: "meaning_required" };
  if (meaningFr.length > LEXICON_LIMITS.meaningFr) return { ok: false, error: "meaning_too_long" };
  if (!pack.scripts.includes(draft.script)) return { ok: false, error: "invalid_script" };
  if (register && register.length > LEXICON_LIMITS.register) {
    return { ok: false, error: "register_too_long" };
  }
  if (draft.regions.some((region) => !pack.regions.includes(region))) {
    return { ok: false, error: "unknown_region" };
  }
  if (example && example.length > LEXICON_LIMITS.example) {
    return { ok: false, error: "example_too_long" };
  }

  let sourceId: string | null = null;
  let evidenceUrl: string | null = null;
  if (draft.origin === "licensed_source") {
    sourceId = blankToNull(draft.sourceId);
    if (!sourceId) return { ok: false, error: "source_required" };
    const source = pack.sources.find((s) => s.id === sourceId);
    if (!source) return { ok: false, error: "unknown_source" };
    if (!isClientServable(source)) return { ok: false, error: "source_not_client_servable" };
    if (!isLexiconSource(source)) return { ok: false, error: "source_not_textual" };
  } else if (draft.origin === "public_observation") {
    evidenceUrl = blankToNull(draft.evidenceUrl);
    if (!evidenceUrl) return { ok: false, error: "evidence_required" };
    if (evidenceUrl.length > LEXICON_LIMITS.url || !isHttpUrl(evidenceUrl)) {
      return { ok: false, error: "invalid_evidence_url" };
    }
  }

  return {
    ok: true,
    normalized: normalizeTerm(term),
    draft: {
      term,
      script: draft.script,
      meaningFr,
      register,
      // Ordre du pack, sans doublon.
      regions: pack.regions.filter((region) => draft.regions.includes(region)),
      sector: draft.sector,
      example,
      origin: draft.origin,
      sourceId,
      evidenceUrl,
    },
  };
}

export type ReviewAction = "validate" | "reject";
export type ReviewError = "not_reviewable" | "self_review" | "note_required" | "note_too_long";

/**
 * Transition de relecture :
 *  - valider : seulement une entrée proposée, par une autre personne que celle qui l'a proposée ;
 *  - rejeter : une entrée proposée ou déjà validée (retrait), avec un motif.
 */
export function reviewTransition(
  entry: Pick<LexiconEntry, "status" | "proposedBy">,
  action: ReviewAction,
  reviewerId: string,
  note: string | null,
):
  | { readonly ok: true; readonly status: LexiconStatus }
  | { readonly ok: false; readonly error: ReviewError } {
  const text = note?.trim() ?? "";
  if (text.length > LEXICON_LIMITS.note) return { ok: false, error: "note_too_long" };
  if (action === "validate") {
    if (entry.status !== "proposed") return { ok: false, error: "not_reviewable" };
    if (entry.proposedBy === reviewerId) return { ok: false, error: "self_review" };
    return { ok: true, status: "validated" };
  }
  if (entry.status === "rejected") return { ok: false, error: "not_reviewable" };
  if (text === "") return { ok: false, error: "note_required" };
  return { ok: true, status: "rejected" };
}

export interface ClientTerm {
  readonly term: string;
  readonly meaningFr: string;
  readonly register?: string;
}

/**
 * Termes servables aux clients (génération, plus tard MCP) : entrées validées dont la provenance
 * est toujours servable. La portée d'une source est revérifiée à chaque lecture : si une source
 * passe en évaluation interne, ses termes cessent d'être servis.
 */
export function clientTerms(
  pack: LanguagePack,
  entries: readonly LexiconEntry[],
  limit = 200,
): ClientTerm[] {
  return entries
    .filter((entry) => entry.packId === pack.id && entry.status === "validated")
    .filter((entry) => {
      if (entry.origin !== "licensed_source") return true;
      const source = pack.sources.find((s) => s.id === entry.sourceId);
      return source !== undefined && isLexiconSource(source);
    })
    .slice(0, limit)
    .map((entry) => ({
      term: entry.term,
      meaningFr: entry.meaningFr,
      ...(entry.register ? { register: entry.register } : {}),
    }));
}
