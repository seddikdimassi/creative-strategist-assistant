import { describe, expect, it } from "vitest";
import { isClientServable, sourceScope, sourceVerdict, type LanguagePackSource } from "../types.js";
import { tnDerja } from "./index.js";

const byId = (id: string): LanguagePackSource => {
  const source = tnDerja.sources.find((candidate) => candidate.id === id);
  if (!source) throw new Error(`source absente : ${id}`);
  return source;
};
const verdictOf = (id: string): string => sourceVerdict(byId(id));

describe("sources du pack tn-derja", () => {
  it("chaque source a un identifiant unique, une révision et une date de vérification", () => {
    const ids = tnDerja.sources.map((source) => source.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const source of tnDerja.sources) {
      expect(source.revision, source.id).toMatch(/^[0-9a-f]{10}$/);
      expect(source.retrievedAt, source.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("une licence absente ou non commerciale bloque l'usage en production", () => {
    for (const source of tnDerja.sources) {
      if (source.license === null) expect(source.usage, source.id).toBe("no_license");
      if (source.license?.includes("-nc")) expect(source.usage, source.id).toBe("non_commercial");
    }
    expect(verdictOf("achermiti/derja")).toBe("blocked");
    expect(verdictOf("linagora/TunisianMMLU")).toBe("blocked");
    expect(verdictOf("TuniSpeech-AI/TuniSpeech-21h")).toBe("blocked");
  });

  it("un corpus agrégé reste à valider tant que ses sources d'origine ne sont pas vérifiées", () => {
    expect(verdictOf("linagora/Tunisian_Derja_Dataset")).toBe("needs_review");
    expect(verdictOf("Syrinesmati/tunisian-dialect-corpus")).toBe("needs_review");
    expect(verdictOf("Nehdi/TuniziBigBench")).toBe("needs_review");
  });

  it("une licence permissive sans source d'origine en attente est utilisable", () => {
    expect(verdictOf("tunis-ai/tunisian-msa-parallel-corpus")).toBe("ok");
    expect(verdictOf("abdouuu/tunisian_chatbot_data")).toBe("ok");
  });

  it("LINAGORA garde son attribution et le détail de ses 14 sous-corpus", () => {
    const linagora = tnDerja.sources.find((source) => source.id.startsWith("linagora/Tunisian"));
    expect(linagora?.license).toBe("cc-by-sa-4.0");
    expect(linagora?.note).toContain("Wajdi Ghezaiel");
    expect(linagora?.upstream).toHaveLength(14);
  });

  it("LINAGORA est réservé à l'évaluation interne, jamais servi aux clients", () => {
    const linagora = tnDerja.sources.find((s) => s.id === "linagora/Tunisian_Derja_Dataset");
    if (!linagora) throw new Error("LINAGORA absent");
    expect(sourceScope(linagora)).toBe("internal_evaluation");
    expect(isClientServable(linagora)).toBe(false);
    expect(linagora.restriction?.legalReview).toBe("pending");
  });

  it("aucune ressource LINAGORA n'est servie aux clients, quelle que soit sa licence", () => {
    const fromLinagora = tnDerja.sources.filter((s) => s.id.startsWith("linagora/"));
    expect(fromLinagora.length).toBeGreaterThan(1);
    for (const source of fromLinagora) {
      expect(isClientServable(source), source.id).toBe(false);
      // Licence non commerciale : bloquée, la restriction ne la débloque pas.
      if (sourceVerdict(source) !== "blocked") {
        expect(sourceScope(source), source.id).toBe("internal_evaluation");
      }
    }
  });

  it("seules les sources permissives sans restriction sont servies aux clients", () => {
    const served = tnDerja.sources.filter(isClientServable);
    expect(served.length).toBeGreaterThan(0);
    for (const source of served) {
      expect(source.usage, source.id).toBe("permissive");
      expect(source.restriction, source.id).toBeUndefined();
    }
    // Partage à l'identique sans décision : ni client, ni interne tant que rien n'est décidé.
    expect(sourceScope(byId("hamzabouajila/tunisian-derja-unified-raw-corpus"))).toBe("none");
    expect(sourceScope(byId("linagora/TunisianMMLU"))).toBe("none");
  });

  it("une restriction ne débloque jamais une source bloquée", () => {
    const blocked = {
      id: "x",
      title: "x",
      kind: "text" as const,
      license: null,
      usage: "no_license" as const,
      retrievedAt: "2026-12-05",
      restriction: {
        scope: "internal_evaluation" as const,
        decidedBy: "x",
        decidedAt: "2026-12-05",
        reason: "x",
        legalReview: "done" as const,
      },
    };
    expect(sourceScope(blocked)).toBe("none");
  });

  it("le partage à l'identique est signalé comme une obligation", () => {
    expect(
      sourceVerdict({
        id: "x",
        title: "x",
        kind: "text",
        license: "cc-by-sa-4.0",
        usage: "share_alike",
        retrievedAt: "2026-12-05",
      }),
    ).toBe("ok_with_obligations");
  });
});
