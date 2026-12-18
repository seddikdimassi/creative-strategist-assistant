// @vitest-environment jsdom
import {
  DEADLINE_LABELS,
  DEFAULT_MISSION,
  DEMO_SERUM,
  LOCK_LABELS,
  OBJECTIVE_LABELS,
  RESOURCE_LABELS,
  STEP_CTA,
  applyRunAction,
  createRun,
  formatUsd,
  serializeRuns,
  type CreativeRun,
  type RunAction,
} from "@jalgha/core";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import { loadRuns, saveRuns, sortRuns } from "./session.js";

const NOW = "2026-12-07T10:00:00.000Z";
const USER = { id: "u1", name: "Seddik", email: "seddik@example.tn" };
const TENANT = {
  id: "t1",
  name: "Nour",
  siteUrl: "https://nour.example/",
  createdAt: NOW,
  updatedAt: NOW,
};
const KEY = `csa.runs.${USER.id}`;

function newRun(id = "run-1"): CreativeRun {
  return createRun({
    id,
    now: NOW,
    entry: { kind: "link", label: DEMO_SERUM.url, category: "cosmetics" },
    mode: "classic",
    challenge: "direct",
    number: 1,
  });
}

const act = (run: CreativeRun, ...actions: RunAction[]): CreativeRun =>
  actions.reduce((current, action) => applyRunAction(current, action, NOW), run);

/** Un run déjà arrivé au Creative Prompt Engine, angle « transparence » choisi. */
function atEngine(): CreativeRun {
  return act(
    newRun(),
    { type: "set_mission", mission: DEFAULT_MISSION },
    { type: "advance" },
    { type: "advance" },
    { type: "advance" },
    { type: "choose_battlefield", id: "trust" },
    { type: "advance" },
    { type: "advance" },
    { type: "pick_angle", angleId: "trust.transparency" },
    { type: "advance" },
    { type: "advance" },
  );
}

const storedRuns = (): CreativeRun[] => loadRuns(USER.id);
const storedRun = (): CreativeRun | undefined => storedRuns()[0];

async function open(hash: string) {
  window.location.hash = hash;
  render(<App />);
  await waitFor(() => expect(screen.queryByText("Chargement…")).toBeNull());
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      String(input) === "/api/v1/me"
        ? Response.json({ user: USER, tenant: TENANT })
        : Response.json({}, { status: 404 }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("enregistrement des Creative Runs", () => {
  it("garde les runs de chaque compte séparés", () => {
    expect(saveRuns("a", [newRun("run-a")])).toBe(true);
    expect(loadRuns("a").map((run) => run.id)).toEqual(["run-a"]);
    expect(loadRuns("b")).toEqual([]);
  });

  it("repart de zéro si l'enregistrement est illisible", () => {
    window.localStorage.setItem(KEY, "{pas du json");
    expect(loadRuns(USER.id)).toEqual([]);
  });

  it("classe du plus récent au plus ancien", () => {
    const old = newRun("old");
    const recent = { ...newRun("recent"), updatedAt: "2026-12-08T10:00:00.000Z" };
    expect(sortRuns([old, recent]).map((run) => run.id)).toEqual(["recent", "old"]);
  });
});

describe("accueil", () => {
  it("montre une phrase, un bouton et aucun run au départ", async () => {
    await open("#/creative");
    expect(
      screen.getByRole("heading", { name: "Find the angle. Build the test. Learn faster." }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Start Creative" }).getAttribute("href")).toBe(
      "#/creative/nouveau",
    );
    expect(screen.getByText(/Tu n'en as pas encore/)).toBeTruthy();
  });

  it("liste les runs enregistrés et permet de les rouvrir", async () => {
    window.localStorage.setItem(KEY, serializeRuns([atEngine()]));
    await open("#/creative");
    const link = screen.getByRole("link", { name: /Creative Prompt Engine/ });
    expect(link.getAttribute("href")).toBe("#/creative/run-1");
  });

  it("dit clairement qu'un run est introuvable", async () => {
    await open("#/creative/inconnu");
    expect(screen.getByText("Ce Creative Run n'existe pas dans ce navigateur.")).toBeTruthy();
  });
});

describe("Start Creative", () => {
  it("propose les trois entrées et refuse de démarrer sans produit", async () => {
    await open("#/creative/nouveau");
    const entries = within(screen.getByRole("radiogroup", { name: "Façon de commencer" }));
    expect(entries.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      expect.stringContaining("Importer une image"),
      expect.stringContaining("Coller un lien"),
      expect.stringContaining("Choisir une catégorie"),
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Start Creative" }));
    expect(screen.getByRole("alert").textContent).toContain("Colle un lien complet");
    expect(storedRuns()).toEqual([]);

    fireEvent.click(entries.getByRole("radio", { name: /Choisir une catégorie/ }));
    expect(screen.getByRole("button", { name: "Cosmétiques et soins" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Compléments alimentaires et nutrition bien-être" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start Creative" }));
    expect(screen.getByRole("alert").textContent).toBe("Choisis une catégorie.");

    fireEvent.click(entries.getByRole("radio", { name: /Importer une image/ }));
    expect(screen.getByLabelText("Ton image")).toBeTruthy();
  });

  it("crée un run avec le mode et le niveau de challenge choisis, puis l'enregistre", async () => {
    await open("#/creative/nouveau");
    fireEvent.click(screen.getByRole("button", { name: "Utiliser le lien de l'exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "Go Wild" }));
    fireEvent.click(screen.getByRole("button", { name: "Très direct" }));
    fireEvent.click(screen.getByRole("button", { name: "Start Creative" }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "Mission" })).toBeTruthy());
    expect(storedRun()).toMatchObject({
      mode: "wild",
      challenge: "very_direct",
      step: "mission",
      entry: { kind: "link", label: DEMO_SERUM.url },
    });
    expect(window.location.hash).toBe(`#/creative/${storedRun()?.id}`);
  });
});

describe("Creative Run", () => {
  it("bloque la suite tant que la Mission est incomplète, puis reformule", async () => {
    window.localStorage.setItem(KEY, serializeRuns([newRun()]));
    await open("#/creative/run-1");

    const next = screen.getByRole("button", { name: STEP_CTA.mission });
    expect(next).toHaveProperty("disabled", true);
    expect(screen.getByText(/Complète ta Mission/)).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: OBJECTIVE_LABELS[DEFAULT_MISSION.objective] }),
    );
    fireEvent.click(screen.getByRole("button", { name: formatUsd(100) }));
    fireEvent.click(
      screen.getByRole("button", { name: DEADLINE_LABELS[DEFAULT_MISSION.deadline] }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: RESOURCE_LABELS[DEFAULT_MISSION.resources] }),
    );

    expect(screen.getByText("Ce que j'ai compris")).toBeTruthy();
    expect(next).toHaveProperty("disabled", false);
    fireEvent.click(next);
    expect(screen.getByRole("heading", { name: "Analyse du produit" })).toBeTruthy();
    expect(storedRun()?.step).toBe("analysis");
  });

  it("conteste une cible trop large, avec la relance attendue", async () => {
    const run = act(
      newRun(),
      { type: "set_mission", mission: DEFAULT_MISSION },
      { type: "advance" },
      { type: "advance" },
    );
    window.localStorage.setItem(KEY, serializeRuns([run]));
    await open("#/creative/run-1");
    expect(screen.getByRole("heading", { name: "Diagnostic" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Ta réponse"), {
      target: { value: "Je veux cibler les femmes de 25 à 35 ans avec des problèmes de peau." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));

    const log = within(screen.getByRole("log"));
    expect(log.getByText("Je te challenge")).toBeTruthy();
    expect(
      log.getByText(
        "C'est encore trop large. Quel problème veux-tu traiter en premier : les imperfections actuelles, les marques après l'acné ou une routine trop compliquée ? Ces situations ne déclenchent pas le même achat.",
      ),
    ).toBeTruthy();
  });

  it("retrouve la session là où elle s'était arrêtée", async () => {
    window.localStorage.setItem(KEY, serializeRuns([atEngine()]));
    await open("#/creative/run-1");
    expect(screen.getByRole("heading", { name: "Creative Prompt Engine" })).toBeTruthy();
    expect(screen.getByText("Enregistré dans ce navigateur")).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Ce que l'assistant comprend" })).toBeTruthy();
  });

  it("ne change pas un élément verrouillé quand on régénère", async () => {
    window.localStorage.setItem(KEY, serializeRuns([atEngine()]));
    await open("#/creative/run-1");
    const hook = storedRun()?.concept?.hook;
    const tone = storedRun()?.concept?.tone;
    expect(hook).toBeTruthy();

    const locks = within(screen.getByRole("region", { name: "Ce qui ne doit pas changer" }));
    expect(locks.getByRole("button", { name: new RegExp(`^${LOCK_LABELS.angle}`) })).toHaveProperty(
      "disabled",
      true,
    );
    const lock = locks.getByRole("button", { name: new RegExp(`^${LOCK_LABELS.hook}`) });
    fireEvent.click(lock);
    expect(lock.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Régénérer" }));
    expect(storedRun()?.concept?.hook).toBe(hook);
    expect(storedRun()?.concept?.tone).not.toBe(tone);
    expect(screen.getByText("Hook : inchangé (verrouillé).")).toBeTruthy();
  });

  it("produit les dix sorties, sans arabe ni Derja générés", async () => {
    window.localStorage.setItem(KEY, serializeRuns([atEngine()]));
    await open("#/creative/run-1");
    const titles = Array.from(document.querySelectorAll(".cs-output summary span:first-child")).map(
      (node) => node.textContent,
    );
    expect(titles).toHaveLength(10);
    expect(titles[0]).toMatch(/Description produit/);
    expect(titles[8]).toMatch(/Derja/);
    expect(document.querySelector(".cs-outputs")?.textContent).not.toMatch(/[؀-ۿ]/);
    expect(screen.getByRole("button", { name: "Demander la version arabe" })).toBeTruthy();
  });
});
