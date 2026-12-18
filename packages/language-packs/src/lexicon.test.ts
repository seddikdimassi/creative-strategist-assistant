import { describe, expect, it } from "vitest";
import {
  clientTerms,
  normalizeTerm,
  reviewTransition,
  validateDraft,
  type LexiconDraft,
  type LexiconEntry,
} from "./lexicon.js";
import { tnDerja, TN_GOVERNORATES } from "./tn-derja/index.js";
import type { LanguagePack } from "./types.js";

/** Pack de test : une source servable, une réservée à l'évaluation interne, une bloquée. */
const PACK: LanguagePack = {
  ...tnDerja,
  sources: [
    {
      id: "ouverte",
      title: "Source ouverte",
      kind: "text",
      license: "apache-2.0",
      usage: "permissive",
      retrievedAt: "2026-12-05",
    },
    {
      id: "interne",
      title: "Source interne",
      kind: "text",
      license: "cc-by-sa-4.0",
      usage: "share_alike",
      retrievedAt: "2026-12-05",
      restriction: {
        scope: "internal_evaluation",
        decidedBy: "Seddik",
        decidedAt: "2026-12-05",
        reason: "test",
        legalReview: "pending",
      },
    },
    {
      id: "modele",
      title: "Modèle ouvert",
      kind: "model",
      license: "apache-2.0",
      usage: "permissive",
      retrievedAt: "2026-12-05",
    },
    {
      id: "bloquee",
      title: "Source bloquée",
      kind: "text",
      license: null,
      usage: "no_license",
      retrievedAt: "2026-12-05",
    },
  ],
};

const DRAFT: LexiconDraft = {
  term: "  barcha  ",
  script: "arabizi",
  meaningFr: " beaucoup ",
  register: "  ",
  regions: [],
  sector: "general",
  example: null,
  origin: "native_contribution",
  sourceId: null,
  evidenceUrl: null,
};

const errorOf = (draft: Partial<LexiconDraft>, pack = PACK) => {
  const result = validateDraft(pack, { ...DRAFT, ...draft });
  return result.ok ? null : result.error;
};

describe("lexique : saisie", () => {
  it("nettoie la saisie et calcule la forme normalisée", () => {
    const result = validateDraft(PACK, { ...DRAFT, regions: ["Tunis", "Ariana", "Tunis"] });
    if (!result.ok) throw new Error(result.error);
    expect(result.draft.term).toBe("barcha");
    expect(result.draft.meaningFr).toBe("beaucoup");
    expect(result.draft.register).toBeNull();
    expect(result.draft.regions).toEqual(["Ariana", "Tunis"]);
    expect(result.normalized).toBe("barcha");
  });

  it("repère les doublons malgré la casse, les espaces, les harakat et le tatweel", () => {
    expect(normalizeTerm("Barcha  Behi")).toBe(normalizeTerm("barcha behi"));
    expect(normalizeTerm("بَرْشَا")).toBe(normalizeTerm("برشا"));
    expect(normalizeTerm("بـرشا")).toBe(normalizeTerm("برشا"));
  });

  it("refuse une saisie incomplète ou hors du pack", () => {
    expect(errorOf({ term: " " })).toBe("term_required");
    expect(errorOf({ term: "x".repeat(121) })).toBe("term_too_long");
    expect(errorOf({ meaningFr: "" })).toBe("meaning_required");
    expect(errorOf({ script: "cyrillic" as LexiconDraft["script"] })).toBe("invalid_script");
    expect(errorOf({ register: "r".repeat(41) })).toBe("register_too_long");
    expect(errorOf({ regions: ["Paris"] })).toBe("unknown_region");
    expect(errorOf({ example: "e".repeat(301) })).toBe("example_too_long");
  });

  it("exige une provenance : jamais une source réservée à l'évaluation interne ni bloquée", () => {
    expect(errorOf({ origin: "licensed_source" })).toBe("source_required");
    expect(errorOf({ origin: "licensed_source", sourceId: "inconnue" })).toBe("unknown_source");
    expect(errorOf({ origin: "licensed_source", sourceId: "interne" })).toBe(
      "source_not_client_servable",
    );
    expect(errorOf({ origin: "licensed_source", sourceId: "bloquee" })).toBe(
      "source_not_client_servable",
    );
    expect(errorOf({ origin: "licensed_source", sourceId: "ouverte" })).toBeNull();
    expect(errorOf({ origin: "licensed_source", sourceId: "modele" })).toBe("source_not_textual");
    // LINAGORA, dans le vrai pack : évaluation interne seulement.
    expect(
      errorOf({ origin: "licensed_source", sourceId: "linagora/Tunisian_Derja_Dataset" }, tnDerja),
    ).toBe("source_not_client_servable");

    expect(errorOf({ origin: "public_observation" })).toBe("evidence_required");
    expect(errorOf({ origin: "public_observation", evidenceUrl: "javascript:alert(1)" })).toBe(
      "invalid_evidence_url",
    );
    expect(
      errorOf({ origin: "public_observation", evidenceUrl: "https://www.facebook.com/ad/1" }),
    ).toBeNull();
  });

  it("le pack tn-derja localise par gouvernorat (24), sans découpage dialectal inventé", () => {
    expect(TN_GOVERNORATES).toHaveLength(24);
    expect(new Set(TN_GOVERNORATES).size).toBe(24);
    expect(tnDerja.registers).toEqual([]);
  });
});

describe("lexique : relecture", () => {
  const proposed = { status: "proposed" as const, proposedBy: "u1" };

  it("valide à quatre yeux seulement", () => {
    expect(reviewTransition(proposed, "validate", "u1", null)).toEqual({
      ok: false,
      error: "self_review",
    });
    expect(reviewTransition(proposed, "validate", "u2", null)).toEqual({
      ok: true,
      status: "validated",
    });
    expect(reviewTransition({ ...proposed, status: "validated" }, "validate", "u2", null)).toEqual({
      ok: false,
      error: "not_reviewable",
    });
  });

  it("rejette avec un motif, y compris une entrée déjà validée (retrait)", () => {
    expect(reviewTransition(proposed, "reject", "u2", "  ")).toEqual({
      ok: false,
      error: "note_required",
    });
    expect(reviewTransition(proposed, "reject", "u1", "faux sens")).toEqual({
      ok: true,
      status: "rejected",
    });
    expect(
      reviewTransition({ ...proposed, status: "validated" }, "reject", "u2", "vieilli"),
    ).toEqual({ ok: true, status: "rejected" });
    expect(reviewTransition({ ...proposed, status: "rejected" }, "reject", "u2", "x")).toEqual({
      ok: false,
      error: "not_reviewable",
    });
    expect(reviewTransition(proposed, "reject", "u2", "n".repeat(501))).toEqual({
      ok: false,
      error: "note_too_long",
    });
  });
});

describe("lexique : termes servis aux clients", () => {
  const entry = (overrides: Partial<LexiconEntry>): LexiconEntry => ({
    ...DRAFT,
    id: "e",
    packId: PACK.id,
    term: "barcha",
    meaningFr: "beaucoup",
    register: null,
    normalized: "barcha",
    status: "validated",
    version: 2,
    proposedBy: "u1",
    reviewedBy: "u2",
    reviewNote: null,
    createdAt: "2026-12-06",
    updatedAt: "2026-12-06",
    ...overrides,
  });

  it("ne sert que les entrées validées dont la provenance reste servable", () => {
    const terms = clientTerms(PACK, [
      entry({ term: "barcha", register: "familier" }),
      entry({ term: "proposée", status: "proposed" }),
      entry({ term: "rejetée", status: "rejected" }),
      entry({ term: "autre pack", packId: "ma-darija" }),
      entry({ term: "ouverte", origin: "licensed_source", sourceId: "ouverte" }),
      // Source passée en évaluation interne après validation : cesse d'être servie.
      entry({ term: "interne", origin: "licensed_source", sourceId: "interne" }),
    ]);
    expect(terms).toEqual([
      { term: "barcha", meaningFr: "beaucoup", register: "familier" },
      { term: "ouverte", meaningFr: "beaucoup" },
    ]);
    expect(clientTerms(PACK, [entry({}), entry({ term: "b" })], 1)).toHaveLength(1);
  });
});
