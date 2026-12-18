// @vitest-environment jsdom
import {
  reviewTransition,
  tnDerja,
  validateDraft,
  type LexiconDraft,
  type LexiconEntry,
} from "@jalgha/language-packs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LexiconScreen } from "./LexiconScreen.js";

const ME = "u-moi";
const OTHER = "u-autre";
const NOW = "2026-12-06T09:00:00.000Z";

const entry = (id: string, term: string, proposedBy: string): LexiconEntry => ({
  id,
  packId: "tn-derja",
  term,
  normalized: term,
  script: "arabizi",
  meaningFr: `sens de ${term}`,
  register: null,
  regions: [],
  sector: "general",
  example: null,
  origin: "native_contribution",
  sourceId: null,
  evidenceUrl: null,
  status: "proposed",
  version: 1,
  proposedBy,
  reviewedBy: null,
  reviewNote: null,
  createdAt: NOW,
  updatedAt: NOW,
});

/** Faux serveur : applique les règles du pack, comme l'API. */
let entries: LexiconEntry[];
const requests: { method: string; path: string; body: Record<string, unknown> }[] = [];

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input), "http://localhost");
  const method = init?.method ?? "GET";
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  requests.push({ method, path: url.pathname, body });
  const fail = (status: number, code: string, message: string) =>
    Response.json({ error: { code, message } }, { status });

  if (url.pathname === "/api/v1/lexicon" && method === "GET") {
    const status = url.searchParams.get("status");
    return Response.json({
      packId: "tn-derja",
      entries: entries.filter((e) => !status || e.status === status),
      people: { [ME]: "Moi", [OTHER]: "Amira" },
      options: {
        scripts: tnDerja.scripts,
        regions: tnDerja.regions,
        registers: ["familier"],
        sectors: ["general", "cosmetics", "supplements"],
        sources: [],
      },
    });
  }
  if (url.pathname === "/api/v1/lexicon" && method === "POST") {
    const checked = validateDraft(tnDerja, body as unknown as LexiconDraft);
    if (!checked.ok) return fail(422, checked.error, checked.error);
    const created = {
      ...entry(`e${entries.length + 1}`, checked.draft.term, ME),
      ...checked.draft,
    };
    entries = [...entries, created];
    return Response.json({ entry: created }, { status: 201 });
  }
  const review = /^\/api\/v1\/lexicon\/([^/]+)\/review$/.exec(url.pathname);
  if (review && method === "POST") {
    const target = entries.find((e) => e.id === review[1]);
    if (!target) return fail(404, "not_found", "Introuvable.");
    if (target.version !== body["baseVersion"]) return fail(409, "version_conflict", "Conflit.");
    const result = reviewTransition(
      target,
      body["action"] as "validate" | "reject",
      ME,
      (body["note"] as string | null) ?? null,
    );
    if (!result.ok) return fail(422, result.error, "Refusé.");
    const updated = {
      ...target,
      status: result.status,
      version: target.version + 1,
      reviewedBy: ME,
      reviewNote: (body["note"] as string | null) ?? null,
    };
    entries = entries.map((e) => (e.id === target.id ? updated : e));
    return Response.json({ entry: updated });
  }
  return fail(404, "not_found", "Introuvable.");
});

beforeEach(() => {
  entries = [entry("e1", "mezyena", OTHER), entry("e2", "barcha", ME)];
  requests.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cardOf = async (term: string): Promise<HTMLElement> => {
  const node = await screen.findByText(term);
  const card = node.closest("li");
  if (!card) throw new Error(`carte absente : ${term}`);
  return card;
};

describe("LexiconScreen", () => {
  it("on ne valide pas sa propre proposition ; celle d'un autre se valide et quitte la liste", async () => {
    render(<LexiconScreen userId={ME} />);
    const own = await cardOf("barcha");
    expect(within(own).getByRole("button", { name: "Valider" })).toHaveProperty("disabled", true);
    expect(within(own).getByText(/un autre relecteur doit valider/)).toBeTruthy();

    const other = await cardOf("mezyena");
    expect(within(other).getByText(/Proposée par Amira/)).toBeTruthy();
    fireEvent.click(within(other).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(screen.queryByText("mezyena")).toBeNull());
    const sent = requests.find((r) => r.path === "/api/v1/lexicon/e1/review");
    expect(sent?.body).toEqual({ action: "validate", note: null, baseVersion: 1 });

    fireEvent.click(screen.getByRole("tab", { name: "Validées" }));
    expect(await screen.findByText("mezyena")).toBeTruthy();
  });

  it("un rejet exige un motif", async () => {
    render(<LexiconScreen userId={ME} />);
    const card = await cardOf("mezyena");
    fireEvent.click(within(card).getByRole("button", { name: "Rejeter" }));
    const confirm = within(card).getByRole("button", { name: "Confirmer le rejet" });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.change(within(card).getByLabelText(/Motif du rejet/), {
      target: { value: "Pas dans ce sens" },
    });
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByText("mezyena")).toBeNull());
    expect(requests.find((r) => r.path.endsWith("/review"))?.body).toMatchObject({
      action: "reject",
      note: "Pas dans ce sens",
    });
  });

  it("propose une expression avec ses régions ; sans source servable, le dit", async () => {
    render(<LexiconScreen userId={ME} />);
    fireEvent.click(await screen.findByRole("button", { name: "Proposer une expression" }));
    fireEvent.change(screen.getByLabelText("Expression"), { target: { value: "ya3tik essa7a" } });
    fireEvent.change(screen.getByLabelText("Sens en français"), { target: { value: "merci" } });
    fireEvent.click(screen.getByLabelText("Sfax"));
    fireEvent.click(screen.getByLabelText(/Source sous licence/));
    expect(screen.getByText(/Aucune source sous licence ne peut alimenter/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Apport d'un relecteur natif/));
    fireEvent.click(screen.getByRole("button", { name: "Proposer" }));

    expect(await screen.findByText("ya3tik essa7a")).toBeTruthy();
    const sent = requests.find((r) => r.method === "POST" && r.path === "/api/v1/lexicon");
    expect(sent?.body).toMatchObject({
      term: "ya3tik essa7a",
      meaningFr: "merci",
      regions: ["Sfax"],
      origin: "native_contribution",
    });
  });
});
