// @vitest-environment jsdom
import {
  answerQuestion,
  confirmForGeneration,
  extractProduct,
  keyFieldProgress,
  startDiscovery,
  type ProductBrief,
} from "@jalgha/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialStep, ProductScreen } from "./ProductScreen.js";

const URL = "https://www.boutique.example.tn/product/lampe-solaire";
const NOW = "2026-12-07T09:00:00.000Z";
const html = `<script id="storefront-bootstrap" type="application/json">${JSON.stringify({
  data: {
    store: { currency: "TND" },
    products: [{ name: "Lampe solaire", urlSlug: "lampe-solaire", salePrice: 29, shippingFee: 7 }],
  },
})}</script>`;
const extraction = extractProduct(html, URL, NOW);
const initial = startDiscovery(extraction, NOW);

const must = (result: ReturnType<typeof answerQuestion>): ProductBrief => {
  if (!result.ok) throw new Error(result.error);
  return result.brief;
};
const filled = keyFieldProgress(initial).missing.reduce(
  (brief, topic) => must(answerQuestion(brief, topic, `Réponse ${topic}`, NOW)),
  initial,
);

/** Faux serveur : un produit, son brief, et une génération qui confirme le brief comme l'API. */
let brief: ProductBrief;
let generated: boolean;
const posts: string[] = [];
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = String(input);
  const method = init?.method ?? "GET";
  if (path === "/api/v1/products/p1" && method === "GET") {
    return Response.json({
      product: { id: "p1", url: URL, createdAt: NOW, extraction, brief },
    });
  }
  if (path === "/api/v1/products/p1/portfolio" && method === "GET") {
    return Response.json({
      portfolio: null,
      canGenerate: true,
      generationCost: 0,
      unlockCost: 1,
      balance: { available: 0, held: 0 },
      simulated: true,
    });
  }
  if (path === "/api/v1/products/p1/portfolio" && method === "POST") {
    posts.push(path);
    brief = must(confirmForGeneration(brief, NOW));
    generated = true;
    return Response.json({ portfolio: { id: "x" } }, { status: 201 });
  }
  return Response.json({ error: { code: "not_found", message: "Introuvable." } }, { status: 404 });
});

const stepButton = (name: RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });

beforeEach(() => {
  brief = initial;
  generated = false;
  posts.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("reprise du parcours", () => {
  it("reprend là où le client s'est arrêté", () => {
    expect(initialStep(initial, false)).toBe("product");
    expect(initialStep(filled, false)).toBe("brief");
    expect(initialStep(initial, true)).toBe("creative");
  });
});

describe("parcours produit en trois étapes", () => {
  it("étape 1 : une carte produit et un seul bouton, sans brief ni génération à l'écran", async () => {
    render(<ProductScreen id="p1" onBack={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "Lampe solaire" })).toBeTruthy();
    expect(stepButton(/1\. Produit/).getAttribute("aria-current")).toBe("step");
    // Les briefs créatifs n'existent pas encore : l'étape 3 n'est pas atteignable.
    expect(stepButton(/3\. Briefs créatifs/).disabled).toBe(true);
    expect(screen.queryByText("Brief produit")).toBeNull();
    // Le détail de la lecture est replié.
    expect(screen.getByText("Tout ce que la page affiche").closest("details")?.open).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Préparer le brief →" }));
    expect(screen.getByRole("heading", { name: "Brief produit" })).toBeTruthy();
    expect(stepButton(/2\. Brief/).getAttribute("aria-current")).toBe("step");
    expect(screen.queryByText("Tout ce que la page affiche")).toBeNull();
  });

  it("étape 2 → 3 : « Générer » confirme le brief côté serveur et ouvre les briefs créatifs", async () => {
    brief = filled;
    render(<ProductScreen id="p1" onBack={() => undefined} />);
    // Un brief déjà commencé : on reprend directement à l'étape 2.
    fireEvent.click(
      await screen.findByRole("button", { name: "Générer les briefs créatifs (gratuit)" }),
    );
    await waitFor(() =>
      expect(stepButton(/3\. Briefs créatifs/).getAttribute("aria-current")).toBe("step"),
    );
    expect(posts).toHaveLength(1);
    expect(generated).toBe(true);
    expect(await screen.findByRole("heading", { name: "Briefs créatifs" })).toBeTruthy();

    // Retour au brief depuis l'étape 3 : il est à jour (confirmé), sans conflit de version à venir.
    fireEvent.click(screen.getByRole("button", { name: "Modifier le brief" }));
    expect(screen.getByRole("heading", { name: "Brief produit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voir les briefs créatifs →" })).toBeTruthy();
  });
});
