// @vitest-environment jsdom
import {
  allowRecommendations,
  answerQuestion,
  confirmBrief,
  createMockLlmProvider,
  extractProduct,
  generatePortfolio,
  portfolioView,
  skipRemainingQuestions,
  startDiscovery,
  type CreativePortfolio,
  type ProductBrief,
} from "@jalgha/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PortfolioState } from "./api.js";
import { lockedSummary, PortfolioSection, splitSimulated } from "./PortfolioSection.js";

const NOW = "2026-12-06T09:00:00.000Z";
const URL = "https://www.boutique.example.tn/product/lampe-solaire";
const HTML = `<script id="storefront-bootstrap" type="application/json">${JSON.stringify({
  data: {
    store: { currency: "TND" },
    products: [{ name: "Lampe solaire", urlSlug: "lampe-solaire", salePrice: 29, shippingFee: 7 }],
  },
})}</script>`;
const PORTFOLIO_ID = "6f1d0c1e-1111-4a4a-9b9b-000000000001";

function ok(result: ReturnType<typeof answerQuestion>): ProductBrief {
  if (!result.ok) throw new Error(result.error);
  return result.brief;
}

let portfolio: CreativePortfolio;

beforeAll(async () => {
  let brief = startDiscovery(extractProduct(HTML, URL, NOW), NOW);
  brief = ok(answerQuestion(brief, "audience", "Familles avec jardin", NOW));
  brief = ok(answerQuestion(brief, "problem", "Jardin sombre le soir", NOW));
  brief = ok(allowRecommendations(ok(confirmBrief(skipRemainingQuestions(brief, NOW), NOW))));
  const result = await generatePortfolio({
    brief,
    language: {
      packId: "tn-derja",
      languageName: "Derja tunisienne",
      scripts: ["arabic", "latin", "arabizi"],
      registers: [],
      approvedTerms: [],
      taboos: [],
    },
    provider: createMockLlmProvider(),
    now: NOW,
  });
  if (!result.ok) throw new Error(result.error);
  portfolio = result.portfolio;
});

const onEditBrief = vi.fn();
const Section = ({ briefKey }: { readonly briefKey: string }) => (
  <PortfolioSection
    productId="p1"
    briefKey={briefKey}
    onEditBrief={onEditBrief}
    onGenerated={() => undefined}
  />
);

/** Faux serveur : un portefeuille déjà généré, en accès gratuit, sans crédit. */
let state: PortfolioState;
let events: { kind: string; target?: string }[];
let unlockStatus: number;

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = String(input);
  const method = init?.method ?? "GET";
  if (path === "/api/v1/events") {
    events.push(JSON.parse(String(init?.body)) as { kind: string; target?: string });
    return Response.json({ ok: true }, { status: 201 });
  }
  if (path.endsWith("/unlock") && method === "POST") {
    if (unlockStatus === 402) {
      return Response.json(
        {
          error: {
            code: "insufficient_credits",
            message: "Crédits insuffisants. Aucun crédit n'a été débité.",
          },
        },
        { status: 402 },
      );
    }
    state = {
      ...state,
      balance: { available: 0, held: 0 },
      portfolio: state.portfolio && {
        ...state.portfolio,
        view: portfolioView(portfolio, "unlocked"),
      },
    };
    return Response.json({ portfolio: state.portfolio, balance: state.balance });
  }
  if (path.endsWith("/portfolio") && method === "GET") return Response.json(state);
  return Response.json({ error: { code: "not_found", message: "Introuvable." } }, { status: 404 });
});

beforeEach(() => {
  state = {
    portfolio: {
      id: PORTFOLIO_ID,
      createdAt: NOW,
      stale: false,
      view: portfolioView(portfolio, "free"),
    },
    canGenerate: true,
    generationCost: 1,
    unlockCost: 1,
    balance: { available: 0, held: 0 },
    simulated: true,
  };
  events = [];
  unlockStatus = 402;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SIMULATED = "Simulé · pas encore en Derja";
const teaser = () => screen.getByRole("button", { name: /^🔒 Débloquer/ });

describe("PortfolioSection", () => {
  it("affiche la version gratuite : 1 persona, 1 angle complet, un seul bloc « Débloquer », et marque le simulé ligne par ligne", async () => {
    render(<Section briefKey="1:recommendations_allowed" />);
    expect((await screen.findAllByText(SIMULATED)).length).toBeGreaterThan(0);
    // Le préfixe technique ne s'affiche plus dans le texte.
    expect(document.body.textContent).not.toContain("[Derja simulée]");

    const free = portfolio.angles.find((angle) => angle.id === state.portfolio?.view.freeAngleId);
    if (!free) throw new Error("angle offert absent");
    expect(screen.getByText(free.title, { exact: false })).toBeTruthy();
    expect(screen.getByText("Offert")).toBeTruthy();
    // Le premier hook du concept offert est visible, sans préfixe, avec le badge « simulé ».
    const firstHook = free.subAngles[0]?.concepts[0]?.hooks[0];
    expect(screen.getAllByText(splitSimulated(firstHook?.text ?? "∅").text).length).toBeGreaterThan(
      0,
    );

    // Le reste n'est pas affiché : un seul bloc le résume, sans le texte verrouillé.
    expect(screen.queryByText(/verrouill/)).toBeNull();
    expect(teaser().textContent).toMatch(/autres? (persona|angle)/);
    const others = portfolio.angles.filter((angle) => angle.id !== free.id);
    for (const angle of others) expect(screen.queryByText(angle.title)).toBeNull();
    expect(screen.getByRole("button", { name: /Régénérer \(1 crédit\)/ })).toBeTruthy();
  });

  it("un clic sur le contenu verrouillé est mesuré, puis la question d'intention de payer est posée honnêtement", async () => {
    render(<Section briefKey="1:recommendations_allowed" />);
    await screen.findAllByText(SIMULATED);

    fireEvent.click(teaser());
    await waitFor(() => expect(events[0]?.kind).toBe("locked_content_click"));
    expect(events[0]?.target).toMatch(/^[a-z]+:[A-Za-z0-9-]+$/);

    fireEvent.click(screen.getByRole("button", { name: "Débloquer" }));
    expect(await screen.findByText(/paiement en ligne n'est pas encore ouvert/)).toBeTruthy();
    expect(events.map((event) => event.kind)).toContain("unlock_click");

    fireEvent.click(screen.getByRole("button", { name: "Oui, je paierais" }));
    await waitFor(() => expect(events.map((event) => event.kind)).toContain("pay_intent_yes"));
    expect(screen.getByRole("status").textContent).toMatch(/Merci/);
  });

  it("après déblocage, tout le portefeuille est affiché", async () => {
    unlockStatus = 200;
    render(<Section briefKey="1:recommendations_allowed" />);
    await screen.findAllByText(SIMULATED);
    fireEvent.click(teaser());
    fireEvent.click(screen.getByRole("button", { name: "Débloquer" }));
    await screen.findByText(/portefeuille complet/);
    for (const persona of portfolio.personas) {
      expect(screen.getByText(persona.label)).toBeTruthy();
    }
  });

  it("retire le préfixe simulé du texte, et seulement lui", () => {
    expect(splitSimulated("[Derja simulée] Idée")).toEqual({ text: "Idée", simulated: true });
    expect(splitSimulated("ligne réelle")).toEqual({ text: "ligne réelle", simulated: false });
  });

  it("résume le contenu verrouillé en français correct", () => {
    const free = portfolioView(portfolio, "free");
    expect(lockedSummary(free)).toMatch(/^(\d+ autres? (persona|angle)s?|\d+ concepts?)(, | et )/);
    expect(lockedSummary(portfolioView(portfolio, "unlocked"))).toBe("");
  });

  it("sans champs clés renseignés, renvoie au brief au lieu de proposer la génération", async () => {
    state = { ...state, portfolio: null, canGenerate: false };
    render(<Section briefKey="1:needs_clarification" />);
    expect(await screen.findByText(/Renseignez d'abord les champs clés/)).toBeTruthy();
    // Le retour au brief est toujours à portée, en haut de l'étape.
    fireEvent.click(screen.getByRole("button", { name: "Modifier le brief" }));
    expect(onEditBrief).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Générer/ })).toBeNull();
  });
});
