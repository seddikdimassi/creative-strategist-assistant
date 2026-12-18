// @vitest-environment jsdom
import { CREATIVE_LIBRARY } from "@jalgha/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRoute } from "./App.js";
import { LibraryScreen } from "./LibraryScreen.js";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ entries: CREATIVE_LIBRARY })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("écran Bibliothèque", () => {
  it("montre les formules en brouillon, puis les leviers avec leurs exigences", async () => {
    render(<LibraryScreen />);
    expect(await screen.findByRole("heading", { name: "AIDA" })).toBeTruthy();
    expect(screen.getByText(/Rien n'est utilisé par la génération/)).toBeTruthy();
    expect(screen.getAllByText("Brouillon").length).toBeGreaterThan(0);
    expect(screen.getByText(/Une pub en quatre temps/)).toBeTruthy();
    expect(screen.getByText("Tes mains tiraillent après la vaisselle ?")).toBeTruthy();
    expect(screen.getByText(/Exemple fictif, écrit en français/)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Leviers/ }));
    expect(screen.getByRole("heading", { name: "FOMO (peur de rater)" })).toBeTruthy();
    expect(screen.getByText("« Tout le monde l'a déjà, sauf toi ! »")).toBeTruthy();
    expect(
      screen.getAllByText(/Confirmé par la marque : une date de fin d'offre réelle/).length,
    ).toBeGreaterThan(0);
  });

  it("a sa propre adresse", () => {
    expect(parseRoute("#/bibliotheque")).toEqual({ page: "library" });
  });
});
