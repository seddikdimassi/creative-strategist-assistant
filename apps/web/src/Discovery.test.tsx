// @vitest-environment jsdom
import {
  answerQuestion,
  extractProduct,
  keyFieldProgress,
  startDiscovery,
  TN_MARKET,
  type ProductBrief,
} from "@jalgha/core";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Discovery } from "./Discovery.js";

const URL = "https://www.boutique.example.tn/product/lampe-solaire";
const NOW = "2026-12-05T10:00:00.000Z";
const html = `<script id="storefront-bootstrap" type="application/json">${JSON.stringify({
  data: {
    store: { currency: "TND" },
    products: [{ name: "Lampe solaire", urlSlug: "lampe-solaire", salePrice: 29, shippingFee: 7 }],
  },
})}</script>`;
const initial = startDiscovery(extractProduct(html, URL, NOW), NOW);

const must = (result: ReturnType<typeof answerQuestion>): ProductBrief => {
  if (!result.ok) throw new Error(result.error);
  return result.brief;
};
/** Brief dont les cinq champs clés sont renseignés. */
const filled = keyFieldProgress(initial).missing.reduce(
  (brief, topic) => must(answerQuestion(brief, topic, `Réponse ${topic}`, NOW)),
  initial,
);

/** Faux serveur : applique la logique du cœur, comme l'API, et vérifie la version de base. */
let server: ProductBrief;
const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body)) as Record<string, string | number>;
  if (body["baseVersion"] !== server.version) {
    return Response.json(
      {
        error: { code: "version_conflict", message: "Le brief a changé entre-temps." },
        brief: server,
      },
      { status: 409 },
    );
  }
  const result = answerQuestion(server, String(body["topic"]), String(body["answer"]), NOW);
  if (!result.ok) {
    return Response.json({ error: { code: result.error, message: result.error } }, { status: 409 });
  }
  server = result.brief;
  return Response.json({ brief: server });
});

const onGenerate = vi.fn(async (): Promise<string | null> => null);
const onShowCreative = vi.fn();

function Harness(props: { readonly start?: ProductBrief; readonly hasPortfolio?: boolean }) {
  const [brief, setBrief] = useState(props.start ?? initial);
  return (
    <Discovery
      productId="p1"
      brief={brief}
      onBrief={setBrief}
      market={TN_MARKET}
      hasPortfolio={props.hasPortfolio ?? false}
      onGenerate={onGenerate}
      onShowCreative={onShowCreative}
    />
  );
}

const entryOf = (label: string): HTMLElement => {
  const item = screen.getByText(label, { selector: "strong" }).closest("li");
  if (!item) throw new Error(`entrée absente : ${label}`);
  return item;
};
const generateButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: /Générer les briefs créatifs/ });
const sentBody = (call = 0) =>
  JSON.parse(String(fetchMock.mock.calls[call]?.[1]?.body)) as Record<string, unknown>;

beforeEach(() => {
  server = initial;
  fetchMock.mockClear();
  onGenerate.mockClear();
  onShowCreative.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("étape Brief", () => {
  it("montre les cinq champs clés, replie les autres et ouvre la première question", () => {
    render(<Harness />);
    expect(screen.getByRole("status").textContent).toContain("0/5");
    for (const label of ["Cible", "Problème", "Différence", "Offre", "Interdits"]) {
      expect(within(entryOf(label)).getByText("Inconnu")).toBeTruthy();
    }
    // Une question prioritaire à la fois : celle du premier champ clé inconnu, sur place.
    expect(
      within(entryOf("Cible")).getByLabelText("Qui achète le plus souvent ce produit ?"),
    ).toBeTruthy();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    // Ce que la page a confirmé est rangé sous « Affiner », sans numéro de version à l'écran.
    const refine = screen.getByText(/Affiner \(facultatif\)/).closest("details");
    expect(refine?.open).toBe(false);
    expect(within(refine as HTMLElement).getByText("29 TND")).toBeTruthy();
    expect(screen.queryByText(/version/)).toBeNull();
  });

  it("bloque « Générer » tant qu'un champ clé est inconnu, et dit lesquels", () => {
    render(<Harness />);
    expect(generateButton().disabled).toBe(true);
    expect(
      screen.getByText("Encore à renseigner : Cible, Problème, Différence, Offre, Interdits."),
    ).toBeTruthy();
  });

  it("enregistre des cases cochées comme une réponse, puis ouvre le champ clé suivant", async () => {
    render(<Harness />);
    const target = within(entryOf("Cible"));
    fireEvent.click(target.getByRole("button", { name: "Femmes" }));
    fireEvent.click(target.getByRole("button", { name: "Hommes" }));
    fireEvent.click(target.getByRole("button", { name: "25-35 ans" }));
    fireEvent.click(target.getByRole("button", { name: "35 ans et plus" }));
    fireEvent.click(target.getByRole("button", { name: "Tunis" }));
    fireEvent.change(target.getByRole("textbox"), { target: { value: "peau grasse" } });
    fireEvent.click(target.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("1/5"));
    // « Qui » n'accepte qu'un choix ; « Âge » en accepte plusieurs.
    expect(sentBody()).toEqual({
      action: "answer",
      topic: "audience",
      answer: "Hommes · 25-35 ans, 35 ans et plus · Tunis · peau grasse",
      baseVersion: 1,
    });
    const saved = within(entryOf("Cible"));
    expect(saved.getByText("Confirmé par vous")).toBeTruthy();
    // La réponse reste visible à sa place, et la question suivante s'ouvre.
    expect(
      saved.getByText("Hommes · 25-35 ans, 35 ans et plus · Tunis · peau grasse"),
    ).toBeTruthy();
    expect(
      within(entryOf("Problème")).getByLabelText("Quel problème règle-t-il pour cette personne ?"),
    ).toBeTruthy();
  });

  it("refuse une réponse vide sans appeler le serveur", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(screen.getByRole("alert").textContent).toContain("Cochez ou écrivez une réponse");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("« Corriger » rouvre la question du champ avec la réponse en place : un seul chemin de saisie", async () => {
    server = filled;
    render(<Harness start={filled} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(within(entryOf("Problème")).getByRole("button", { name: "Corriger" }));
    const box = within(entryOf("Problème")).getByRole<HTMLTextAreaElement>("textbox");
    expect(box.value).toBe("Réponse problem");
    fireEvent.change(box, { target: { value: "Jardin sombre le soir" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(within(entryOf("Problème")).getByText("Jardin sombre le soir")).toBeTruthy(),
    );
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("un champ secondaire se renseigne sans jamais bloquer la génération", async () => {
    server = filled;
    render(<Harness start={filled} />);
    expect(generateButton().disabled).toBe(false);
    expect(within(entryOf("Marge")).getByText("Inconnu")).toBeTruthy();
    fireEvent.click(within(entryOf("Ton")).getByRole("button", { name: "Répondre" }));
    fireEvent.change(within(entryOf("Ton")).getByRole("textbox"), {
      target: { value: "Proche et familier" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(within(entryOf("Ton")).getByText("Confirmé par vous")).toBeTruthy());
    expect(generateButton().disabled).toBe(false);
  });

  it("« Générer » lance la génération sans étape de confirmation, et affiche un échec", async () => {
    render(<Harness start={filled} />);
    expect(screen.getByText("En générant, vous confirmez ce brief tel qu'il est.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Confirmer/ })).toBeNull();
    fireEvent.click(generateButton());
    await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(1));

    onGenerate.mockResolvedValueOnce("Le service de génération ne répond pas.");
    fireEvent.click(generateButton());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("ne répond pas"));
  });

  it("avec des briefs créatifs déjà générés, renvoie vers eux au lieu de régénérer", () => {
    render(<Harness start={filled} hasPortfolio />);
    expect(screen.queryByRole("button", { name: /Générer/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Voir les briefs créatifs →" }));
    expect(onShowCreative).toHaveBeenCalled();
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it("affiche le brief à jour en cas de conflit de version", async () => {
    server = must(answerQuestion(initial, "problem", "Déjà répondu ailleurs", NOW));
    render(<Harness />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("a changé"));
    expect(within(entryOf("Problème")).getByText("Déjà répondu ailleurs")).toBeTruthy();
  });
});
