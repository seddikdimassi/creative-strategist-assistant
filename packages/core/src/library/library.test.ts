import { describe, expect, it } from "vitest";
import { BRIEF_TOPICS, type BriefTopic, type ProductBrief } from "../discovery.js";
import {
  AWARENESS_LEVELS,
  CREATIVE_LIBRARY,
  FRAMEWORKS,
  LEVERS,
  TONES,
  availability,
  servableEntries,
  type LibraryEntry,
} from "./index.js";

const NOW = "2026-12-06T00:00:00.000Z";

/** Brief où seuls les thèmes donnés sont connus. */
function briefKnowing(...known: BriefTopic[]): ProductBrief {
  return {
    productUrl: "https://boutique.example/p",
    version: 1,
    state: "needs_clarification",
    updatedAt: NOW,
    confirmedAt: null,
    confirmedVersion: null,
    entries: BRIEF_TOPICS.map((topic) =>
      known.includes(topic)
        ? {
            topic,
            origin: "client",
            asked: true,
            answer: {
              value: "connu",
              status: "claim",
              sources: [],
              confidence: 0.8,
              producedAt: NOW,
            },
          }
        : {
            topic,
            origin: "unknown",
            asked: false,
            answer: { value: null, status: "unknown", sources: [], confidence: 0, producedAt: NOW },
          },
    ),
  };
}

const byId = (id: string): LibraryEntry => {
  const entry = CREATIVE_LIBRARY.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(id);
  return entry;
};

describe("bibliothèque créative", () => {
  it("couvre formules, leviers, tons et niveaux de conscience, avec des identifiants uniques", () => {
    expect(FRAMEWORKS.length).toBeGreaterThanOrEqual(5);
    expect(LEVERS.map((lever) => lever.id)).toContain("lever.fomo");
    expect(TONES.length).toBeGreaterThanOrEqual(5);
    expect(AWARENESS_LEVELS.map((level) => level.order)).toEqual([1, 2, 3, 4, 5]);
    const ids = CREATIVE_LIBRARY.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of CREATIVE_LIBRARY) {
      expect(entry.id.startsWith(`${entry.kind === "awareness" ? "awareness" : entry.kind}.`)).toBe(
        true,
      );
      expect(entry.summary.length).toBeGreaterThan(10);
    }
  });

  it("ne sert rien tant que Seddik n'a pas validé", () => {
    expect(CREATIVE_LIBRARY.every((entry) => entry.review.status === "draft")).toBe(true);
    expect(servableEntries()).toEqual([]);
    const validated = {
      ...byId("framework.aida"),
      review: { status: "validated", by: "Seddik", at: NOW },
    } as const;
    expect(servableEntries([validated, byId("framework.pas")]).map((entry) => entry.id)).toEqual([
      "framework.aida",
    ]);
  });

  it("ne cite une origine que complète (auteur, œuvre, année)", () => {
    for (const entry of CREATIVE_LIBRARY) {
      if (entry.origin === null) continue;
      expect(entry.origin.author).not.toBe("");
      expect(entry.origin.work).not.toBe("");
      expect(entry.origin.year).toBeGreaterThan(1800);
    }
  });

  it("les formules suggérées par les niveaux de conscience existent", () => {
    const frameworkIds = new Set(FRAMEWORKS.map((framework) => framework.id));
    for (const level of AWARENESS_LEVELS) {
      for (const id of level.suggestedFrameworks) expect(frameworkIds.has(id)).toBe(true);
    }
  });

  it("chaque entrée a une explication simple et un exemple sur un brief fictif", () => {
    for (const entry of CREATIVE_LIBRARY) {
      expect(entry.explanation.length, entry.id).toBeGreaterThan(60);
      expect(entry.example.brief, entry.id).toContain("(produit fictif)");
      expect(entry.example.lines.length, entry.id).toBeGreaterThan(0);
      for (const line of entry.example.lines)
        expect(line.text.length, entry.id).toBeGreaterThan(10);
    }
  });

  it("l'exemple d'une formule suit ses étapes, dans l'ordre", () => {
    for (const framework of FRAMEWORKS) {
      expect(
        framework.example.lines.map((line) => line.label),
        framework.id,
      ).toEqual(framework.steps.map((step) => step.label));
    }
  });

  it("chaque levier montre aussi ce qu'il ne faut pas faire, et pourquoi", () => {
    for (const lever of LEVERS) {
      expect(lever.example.dont?.text.length ?? 0, lever.id).toBeGreaterThan(10);
      expect(lever.example.dont?.why.length ?? 0, lever.id).toBeGreaterThan(10);
    }
  });

  it("aucun exemple à suivre ne promet un résultat garanti ni un effet médical", () => {
    const forbidden = /garanti|guéri|soign|médic|médecin|dermato|traitement|miracle/i;
    for (const entry of CREATIVE_LIBRARY) {
      for (const line of entry.example.lines) expect(line.text, entry.id).not.toMatch(forbidden);
    }
  });

  it("tout levier à risque élevé exige un fait confirmé explicitement", () => {
    for (const lever of LEVERS.filter((candidate) => candidate.risk === "high")) {
      expect(lever.requires.some((requirement) => requirement.kind === "confirmed_fact")).toBe(
        true,
      );
      expect(lever.guardrails.length).toBeGreaterThan(0);
    }
  });
});

describe("disponibilité sur un brief", () => {
  it("refuse un FOMO sans date de fin ni avis confirmés, et explique pourquoi", () => {
    const fomo = byId("lever.fomo");
    const result = availability(fomo, briefKnowing("offer", "stock"));
    expect(result.available).toBe(false);
    expect(result.missing.join(" ")).toContain("date de fin d'offre réelle");
    expect(result.missing.join(" ")).toContain("avis clients vérifiables");
  });

  it("accepte le FOMO quand l'offre est connue et les faits confirmés", () => {
    const result = availability(
      byId("lever.fomo"),
      briefKnowing("offer"),
      new Set(["real_deadline", "verifiable_reviews"] as const),
    );
    expect(result).toEqual({ id: "lever.fomo", available: true, missing: [] });
  });

  it("PAS exige un problème connu ; AIDA n'exige rien", () => {
    expect(availability(byId("framework.pas"), briefKnowing()).missing).toEqual([
      "Il faut connaître : problème.",
    ]);
    expect(availability(byId("framework.pas"), briefKnowing("problem")).available).toBe(true);
    expect(availability(byId("framework.aida"), briefKnowing()).available).toBe(true);
  });

  it("une exigence « l'un ou l'autre » est satisfaite par un seul thème", () => {
    expect(availability(byId("framework.fab"), briefKnowing("differentiation")).available).toBe(
      true,
    );
    expect(availability(byId("framework.fab"), briefKnowing()).missing[0]).toBe(
      "Il faut connaître : composition ou différence.",
    );
  });

  it("une réponse « je ne sais pas » ne compte pas comme connue", () => {
    const brief = briefKnowing();
    const skipped: ProductBrief = {
      ...brief,
      entries: brief.entries.map((entry) =>
        entry.topic === "problem" ? { ...entry, asked: true } : entry,
      ),
    };
    expect(availability(byId("framework.pas"), skipped).available).toBe(false);
  });
});
