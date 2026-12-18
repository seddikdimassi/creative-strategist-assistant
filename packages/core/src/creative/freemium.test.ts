import { describe, expect, it } from "vitest";
import { portfolioView, type AngleView } from "./freemium.js";
import { simulatedPortfolio } from "./mock-llm.js";
import { finalizePortfolio, type CreativePortfolio } from "./portfolio.js";
import type { ProductBrief } from "../discovery.js";

const NOW = "2026-12-06T09:00:00.000Z";

/** Brief minimal confirmé où le produit et la cible sont connus. */
const BRIEF: ProductBrief = {
  productUrl: "https://example.tn/p",
  version: 4,
  state: "recommendations_allowed",
  updatedAt: NOW,
  confirmedAt: NOW,
  confirmedVersion: 4,
  entries: (["product", "audience", "problem"] as const).map((topic) => ({
    topic,
    origin: "client" as const,
    asked: true,
    answer: { value: "x", status: "claim" as const, sources: [], confidence: 0.8, producedAt: NOW },
  })),
};

function portfolio(): CreativePortfolio {
  const raw = simulatedPortfolio({
    productUrl: BRIEF.productUrl,
    version: BRIEF.version,
    entries: [
      { topic: "product", label: "Produit", origin: "client", status: "claim", value: "Lampe" },
      { topic: "audience", label: "Cible", origin: "client", status: "claim", value: "Familles" },
    ],
  });
  return finalizePortfolio(
    raw,
    BRIEF,
    {
      providerId: "mock",
      model: "m",
      simulated: true,
      promptVersion: "v",
      languagePackId: "tn-derja",
    },
    NOW,
  );
}

const visibleAngles = (angles: ReturnType<typeof portfolioView>["angles"]): AngleView[] =>
  angles.filter((angle): angle is AngleView => !angle.locked);

describe("portfolioView gratuit", () => {
  const full = portfolio();
  const view = portfolioView(full, "free");

  it("montre une seule persona, un seul angle, un seul résultat complet", () => {
    expect(view.personas.filter((p) => !p.locked)).toHaveLength(1);
    const angles = visibleAngles(view.angles);
    expect(angles).toHaveLength(1);
    const [angle] = angles;
    expect(angle?.free).toBe(true);
    expect(angle?.id).toBe(view.freeAngleId);
    const concepts = angle?.subAngles.flatMap((s) => (s.locked ? [] : s.concepts)) ?? [];
    expect(concepts.filter((c) => !c.locked)).toHaveLength(1);
    // La persona visible est celle de l'angle offert.
    const persona = view.personas.find((p) => !p.locked);
    expect(persona?.id).toBe(angle?.personaId);
  });

  it("choisit l'angle le plus sûr avant le plus fort", () => {
    // L'angle 1 (bénéfice, sans preuve) est le plus fort, mais l'angle 2 (sans promesse) est plus sûr.
    expect(full.angles[0]?.safety).toBe("needs_proof");
    expect(view.freeAngleId).toBe("a2");
  });

  it("n'envoie aucun contenu verrouillé", () => {
    const json = JSON.stringify(view);
    const lockedPersona = full.personas.find((p) =>
      view.personas.some((v) => v.locked && v.id === p.id),
    );
    const lockedAngle = full.angles.find((a) => a.id !== view.freeAngleId);
    expect(lockedPersona).toBeDefined();
    expect(json).not.toContain(lockedPersona?.label ?? "∅");
    expect(json).not.toContain(lockedAngle?.title ?? "∅");
    expect(json).not.toContain(lockedAngle?.promise ?? "∅");
  });

  it("donne les totaux du portefeuille complet", () => {
    expect(view.counts.personas).toBe(3);
    expect(view.counts.angles).toBe(full.angles.length);
    expect(view.counts.hooks).toBeGreaterThan(3);
  });
});

describe("portfolioView débloqué", () => {
  it("montre tout, sauf le contenu des angles bloqués", () => {
    const base = portfolio();
    const withBlocked: CreativePortfolio = {
      ...base,
      angles: base.angles.map((angle, i) => (i === 3 ? { ...angle, safety: "blocked" } : angle)),
    };
    const view = portfolioView(withBlocked, "unlocked");
    expect(view.personas.every((p) => !p.locked)).toBe(true);
    const angles = visibleAngles(view.angles);
    expect(angles).toHaveLength(base.angles.length);
    expect(angles[3]?.subAngles.every((s) => s.locked)).toBe(true);
    expect(angles[0]?.subAngles.every((s) => !s.locked)).toBe(true);
    expect(JSON.stringify(view)).not.toContain(base.angles[3]?.subAngles[0]?.title ?? "∅");
  });
});
