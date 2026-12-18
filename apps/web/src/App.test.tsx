// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, parseRoute } from "./App.js";

type Handler = (path: string, init?: RequestInit) => Response;
let handler: Handler;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
  handler(String(input), init),
);

const USER = { id: "u1", name: "Seddik", email: "seddik@example.tn" };
const TENANT = {
  id: "t1",
  name: "Mantoujna",
  siteUrl: "https://mantoujna.net/",
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-05T10:00:00.000Z",
};

beforeEach(() => {
  window.location.hash = "";
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("parseRoute", () => {
  it("reconnaît les écrans", () => {
    expect(parseRoute("")).toEqual({ page: "ads" });
    expect(parseRoute("#/pub")).toEqual({ page: "ads" });
    expect(parseRoute("#/pub/abc")).toEqual({ page: "ad", id: "abc" });
    expect(parseRoute("#/creative")).toEqual({ page: "creative" });
    expect(parseRoute("#/creative/nouveau")).toEqual({ page: "creative-new" });
    expect(parseRoute("#/creative/abc")).toEqual({ page: "run", id: "abc" });
    expect(parseRoute("#/travaux")).toEqual({ page: "works" });
    expect(parseRoute("#/travaux/abc")).toEqual({ page: "product", id: "abc" });
    expect(parseRoute("#/espace")).toEqual({ page: "space" });
    expect(parseRoute("#/sources")).toEqual({ page: "sources" });
    expect(parseRoute("#/admin")).toEqual({ page: "admin" });
    expect(parseRoute("#/lexique")).toEqual({ page: "lexicon" });
    expect(parseRoute("#/inconnu")).toEqual({ page: "ads" });
  });
});

describe("App", () => {
  it("montre la connexion sans session, et connecte", async () => {
    let signedIn = false;
    handler = (path, init) => {
      if (path === "/api/v1/me") {
        return signedIn
          ? Response.json({ user: USER, tenant: TENANT })
          : Response.json({ error: { code: "unauthenticated" } }, { status: 401 });
      }
      if (path === "/api/auth/sign-in/email") {
        expect(JSON.parse(String(init?.body))).toEqual({
          email: "seddik@example.tn",
          password: "mot-de-passe-solide",
        });
        signedIn = true;
        return Response.json({});
      }
      if (path === "/api/v1/products") return Response.json({ products: [] });
      return Response.json({}, { status: 404 });
    };
    render(<App />);
    await waitFor(() => expect(screen.getByRole("tab", { name: "Se connecter" })).toBeTruthy());

    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "seddik@example.tn" } });
    fireEvent.change(screen.getByLabelText("Mot de passe"), {
      target: { value: "mot-de-passe-solide" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));

    // Après la connexion, on arrive sur le parcours en 4 étapes ; l'ancien reste accessible.
    await waitFor(() => expect(screen.getByRole("button", { name: "Nouvelle pub" })).toBeTruthy());
    expect(screen.getByRole("link", { name: "Mes pubs" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Parcours détaillé" }).getAttribute("href")).toBe(
      "#/creative",
    );
  });

  it("affiche l'erreur de connexion en clair", async () => {
    handler = (path) =>
      path === "/api/v1/me"
        ? Response.json({ error: { code: "unauthenticated" } }, { status: 401 })
        : Response.json(
            { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
            { status: 401 },
          );
    render(<App />);
    await waitFor(() => expect(screen.getByLabelText("E-mail")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "a@example.tn" } });
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("E-mail ou mot de passe incorrect."),
    );
  });

  it("demande de créer l'espace au premier passage", async () => {
    handler = (path) =>
      path === "/api/v1/me"
        ? Response.json({ user: USER, tenant: null })
        : Response.json({}, { status: 404 });
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Créez votre espace" })).toBeTruthy(),
    );
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("liste les travaux de l'espace", async () => {
    window.location.hash = "#/travaux";
    handler = (path) => {
      if (path === "/api/v1/me") return Response.json({ user: USER, tenant: TENANT });
      if (path === "/api/v1/products") {
        return Response.json({
          products: [
            {
              id: "p1",
              url: "https://mantoujna.net/product/lampe",
              name: "Lampe musicale solaire",
              image: null,
              price: "29 TND",
              briefVersion: 3,
              briefState: "ready_for_confirmation",
              createdAt: TENANT.createdAt,
              updatedAt: TENANT.updatedAt,
            },
          ],
        });
      }
      return Response.json({}, { status: 404 });
    };
    render(<App />);
    await waitFor(() => expect(screen.getByText("Lampe musicale solaire")).toBeTruthy());
    expect(screen.getByRole("heading", { name: "Mes travaux" })).toBeTruthy();
    expect(screen.getByText("À confirmer")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ressources Derja" })).toBeTruthy();
  });

  it("montre les ressources Derja avec leur verdict de licence", async () => {
    window.location.hash = "#/sources";
    handler = (path) =>
      path === "/api/v1/me"
        ? Response.json({ user: USER, tenant: TENANT })
        : Response.json({}, { status: 404 });
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Ressources Derja" })).toBeTruthy(),
    );
    expect(screen.getByText("LINAGORA Tunisian Derja Dataset")).toBeTruthy();
    expect(screen.getAllByText("Bloquée").length).toBeGreaterThan(0);
    const linagora = screen.getByText("LINAGORA Tunisian Derja Dataset").closest("li");
    expect(linagora?.textContent).toContain("Évaluation interne seulement");
    expect(linagora?.textContent).toContain("Validation juridique en attente");
  });
});
