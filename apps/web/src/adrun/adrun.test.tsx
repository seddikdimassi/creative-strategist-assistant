// @vitest-environment jsdom
import {
  DEMO_SERUM,
  applyAdAction,
  createAdRun,
  serializeAdRuns,
  type AdAction,
  type AdRun,
} from "@jalgha/core";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import { translate, translatedShare } from "./i18n.js";
import fr from "./locales/fr.json";
import tn from "./locales/tn.json";
import { loadAdRuns, loadUiLanguage, saveAdRuns } from "./store.js";

const NOW = "2026-12-07T10:00:00.000Z";
const USER = { id: "u1", name: "Seddik", email: "seddik@example.tn" };
const TENANT = {
  id: "t1",
  name: "Nour",
  siteUrl: "https://nour.example/",
  createdAt: NOW,
  updatedAt: NOW,
};
const KEY = `csa.adruns.${USER.id}`;

const act = (run: AdRun, ...actions: AdAction[]): AdRun =>
  actions.reduce((current, action) => applyAdAction(current, action, NOW), run);

const fresh = (): AdRun => createAdRun({ id: "ad-1", now: NOW });
const READ: AdAction = { type: "read_page", entry: { kind: "link", label: DEMO_SERUM.url } };

/** Un run arrivé aux pubs : terrain de la confiance, angle « transparence ». */
function atAds(): AdRun {
  return act(
    fresh(),
    READ,
    { type: "advance" },
    { type: "answer", text: "Celles qui ont déjà essayé plusieurs sérums" },
    { type: "answer", text: "Elle a essayé plusieurs produits, sans résultat" },
    { type: "answer", text: "Peur que ça ne marche pas, comme les autres" },
    { type: "answer", text: "Le produit et son packaging" },
    { type: "answer", text: "Les deux" },
    { type: "advance" },
    { type: "choose_terrain", id: "trust" },
    { type: "advance" },
    { type: "choose_angle", id: "trust.transparency" },
    { type: "advance" },
    { type: "advance" },
  );
}

const stored = (): AdRun | undefined => loadAdRuns(USER.id)[0];
const store = (run: AdRun) => window.localStorage.setItem(KEY, serializeAdRuns([run]));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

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

describe("textes de l'interface", () => {
  it("retombe sur le français quand la Derja n'est pas écrite", () => {
    expect(translate("tn", "home.new")).toBe(fr["home.new"]);
    expect(translate("fr", "fiche.button", { count: 2 })).toBe("Fiche 2/6");
    expect(translatedShare("fr")).toBe(1);
  });

  it("n'accepte dans le fichier Derja que des clés du fichier français", () => {
    expect(Object.keys(tn).filter((key) => !(key in fr))).toEqual([]);
  });

  it("ne contient aucun texte en arabe côté français, et ne nomme jamais « Jalgha »", () => {
    const all = Object.values(fr).join(" ");
    expect(all).not.toMatch(/[؀-ۿ]/);
    expect(all).not.toMatch(/jalgha|derja intelligence/i);
  });
});

describe("enregistrement", () => {
  it("garde les runs de chaque compte séparés", () => {
    expect(saveAdRuns("a", [fresh()])).toBe(true);
    expect(loadAdRuns("a")).toHaveLength(1);
    expect(loadAdRuns("b")).toEqual([]);
  });
});

describe("accueil", () => {
  it("montre un gros bouton, aucun run au départ, et le choix de la langue", async () => {
    await open("");
    expect(screen.getByRole("heading", { name: "Trouve l'angle qui fait vendre." })).toBeTruthy();
    expect(screen.getByText("Tu n'as pas encore de pub en préparation.")).toBeTruthy();

    const languages = within(screen.getByRole("group", { name: "Langue de l'interface" }));
    fireEvent.click(languages.getByRole("button", { name: "Derja" }));
    expect(loadUiLanguage()).toBe("tn");
    // Rien n'est traduit : on le dit, et l'interface reste lisible en français.
    expect(screen.getByText(/n'est pas encore écrite par l'équipe/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nouvelle pub" })).toBeTruthy();
  });

  it("crée un run et l'ouvre à l'étape 1", async () => {
    await open("");
    click("Nouvelle pub");
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Montre-moi ce que tu vends" })).toBeTruthy(),
    );
    expect(window.location.hash).toBe(`#/pub/${stored()?.id}`);
    expect(screen.getByRole("button", { name: "Fiche 0/6" })).toBeTruthy();
  });

  it("liste les runs avec leur étape et permet de les rouvrir ou de les supprimer", async () => {
    store(atAds());
    await open("");
    const link = screen.getByRole("link", { name: /Éclat Net · 30 ml/ });
    expect(link.getAttribute("href")).toBe("#/pub/ad-1");
    expect(link.textContent).toContain("Pubs prêtes");
    expect(link.textContent).toContain("Étape 4 sur 4");

    click("Supprimer : Éclat Net · 30 ml");
    expect(stored()).toBeDefined();
    click("Supprimer pour de bon ?");
    expect(stored()).toBeUndefined();
  });

  it("dit clairement qu'un run est introuvable", async () => {
    await open("#/pub/inconnu");
    expect(screen.getByText("Cette pub n'existe pas dans ce navigateur.")).toBeTruthy();
  });
});

describe("étape 1 : ton produit", () => {
  it("bloque la suite tant que la page n'est pas lue, et refuse un lien vide", async () => {
    store(fresh());
    await open("#/pub/ad-1");
    const next = screen.getByRole("button", { name: "Parler de ton client" });
    expect(next).toHaveProperty("disabled", true);

    click("Lire ma page");
    expect(screen.getByRole("alert").textContent).toContain("Colle le lien de ta page produit");
    expect(stored()?.pageRead).toBe(false);

    fireEvent.change(screen.getByLabelText("Lien de ta page produit"), {
      target: { value: "nour.example/products/eclat-net" },
    });
    click("Lire ma page");
    expect(stored()?.entry).toEqual({
      kind: "link",
      label: "nour.example/products/eclat-net",
    });
    expect(next).toHaveProperty("disabled", false);
    expect(screen.getByText(/Je ne reprendrai aucune promesse telle quelle/)).toBeTruthy();
    // La démonstration le dit : le lien n'est pas vraiment lu.
    expect(screen.getByText(/ton lien et ta photo ne sont pas encore lus/)).toBeTruthy();
  });

  it("montre trois compteurs à toucher, tirés de la page", async () => {
    store(act(fresh(), READ));
    await open("#/pub/ad-1");
    const tabs = within(screen.getByRole("tablist", { name: "Ce que j'ai lu sur ta page" }));
    expect(tabs.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "4vus",
      "6à prouver",
      "5manquants",
    ]);
    // « À prouver » est ouvert d'abord : c'est ce qu'il faut voir en premier.
    expect(screen.getByRole("tabpanel").textContent).toContain(
      "« Un teint plus net, sans attendre »",
    );
    fireEvent.click(tabs.getByRole("tab", { name: /manquants/ }));
    expect(screen.getByRole("tabpanel").textContent).toContain("Mode d'emploi");

    click("Lancer");
    expect(stored()?.objective).toBe("launch");
    expect(screen.getByRole("button", { name: "Fiche 1/6" })).toBeTruthy();
  });
});

describe("étape 2 : ton client", () => {
  it("pose une question par écran et challenge une cible trop large", async () => {
    store(act(fresh(), READ, { type: "advance" }));
    await open("#/pub/ad-1");
    expect(screen.getByText("Question 1 sur 5")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "À qui veux-tu vendre Éclat Net en premier ?" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choisir mon terrain" })).toHaveProperty(
      "disabled",
      true,
    );

    click("Les femmes de 25 à 35 ans");
    expect(screen.getByText("Je te challenge")).toBeTruthy();
    expect(
      screen.getByText("C'est trop large. Ces situations ne déclenchent pas le même achat."),
    ).toBeTruthy();
    expect(screen.getByText("Question 1 sur 5")).toBeTruthy();

    click("Les imperfections actuelles");
    expect(screen.getByText("Question 2 sur 5")).toBeTruthy();
    expect(stored()?.fiche.problem?.text).toBe("Les imperfections actuelles");
  });

  it("accepte « Je ne sais pas » et une réponse écrite, puis montre la fiche prête", async () => {
    store(act(fresh(), READ, { type: "advance" }));
    await open("#/pub/ad-1");
    click("Je ne sais pas");
    expect(stored()?.fiche.audience?.status).toBe("hypothesis");

    click("Écrire");
    fireEvent.change(screen.getByLabelText("Ta réponse, avec tes mots"), {
      target: { value: "elle vient de finir un tube qui n'a rien changé" },
    });
    click("Valider ma réponse");
    expect(stored()?.fiche.situation).toEqual({
      text: "Elle vient de finir un tube qui n'a rien changé",
      status: "confirmed",
    });

    click("Je ne sais pas");
    click("Le produit et son packaging");
    click("Les deux");
    expect(screen.getByRole("heading", { name: "Ta fiche client est prête" })).toBeTruthy();
    expect(screen.getByText("Terminé")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choisir mon terrain" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("ouvre « Ce que j'ai compris » avec le statut de chaque ligne", async () => {
    store(
      act(fresh(), READ, { type: "advance" }, { type: "answer", text: "Les déçues des sérums" }),
    );
    await open("#/pub/ad-1");
    click("Fiche 2/6");
    const sheet = within(screen.getByRole("dialog", { name: "Ce que j'ai compris" }));
    expect(sheet.getByText("Lu sur ta page")).toBeTruthy();
    expect(sheet.getByText("Confirmé par toi")).toBeTruthy();
    expect(sheet.getByText("Déduit")).toBeTruthy();
    expect(sheet.getAllByText("Inconnu")).toHaveLength(4);
    expect(sheet.getByText("Enregistré dans ce navigateur")).toBeTruthy();
    fireEvent.click(sheet.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("étape 3 : ton angle", () => {
  it("fait choisir un terrain, puis un angle, puis montre le cap", async () => {
    const client = act(atAds(), { type: "open", screen: "terrain" });
    store({ ...client, terrainId: null, angleId: null, reached: "terrain" });
    await open("#/pub/ad-1");

    expect(screen.getAllByRole("button", { pressed: false })).toHaveLength(3);
    expect(screen.getByText("Conseillé")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voir les 2 angles" })).toHaveProperty(
      "disabled",
      true,
    );
    click(/Je n'arrive pas à faire confiance/);
    click("Voir les 2 angles");

    expect(screen.getByRole("heading", { name: "Deux angles. Lequel d'abord ?" })).toBeTruthy();
    expect(screen.getByText("Tournable aujourd'hui")).toBeTruthy();
    expect(screen.getByText("Preuve à réunir d'abord")).toBeTruthy();
    expect(screen.getByText(/Je défends « La transparence d'abord »/)).toBeTruthy();
    const [firstAngle] = screen.getAllByRole("button", { name: "Tester celui-ci en premier" });
    if (!firstAngle) throw new Error("aucun angle proposé");
    fireEvent.click(firstAngle);
    click("Valider mon cap");

    const cap = within(screen.getByRole("list", { name: "Ton cap" }));
    expect(cap.getAllByRole("listitem")).toHaveLength(5);
    expect(cap.getByText("La transparence d'abord")).toBeTruthy();
    expect(cap.getByText("Résultat garanti, effet médical, avant/après non prouvé")).toBeTruthy();
  });

  it("refuse une promesse interdite et garde l'ancienne", async () => {
    store(act(atAds(), { type: "back" }));
    await open("#/pub/ad-1");
    click("Modifier : Promesse autorisée");
    fireEvent.change(screen.getByLabelText("Promesse autorisée"), {
      target: { value: "Résultat garanti en 7 jours" },
    });
    click("Enregistrer");
    expect(screen.getByRole("alert").textContent).toContain(
      "Je ne peux pas inscrire cette promesse",
    );
    expect(stored()?.capEdits.promise).toBeNull();
  });

  it("fait confirmer l'offre avant d'en parler dans les pubs", async () => {
    store(act(atAds(), { type: "back" }));
    await open("#/pub/ad-1");
    const cod = within(screen.getByRole("group", { name: "Paiement à la livraison" }));
    expect(stored()?.offer.cod).toBeNull();
    fireEvent.click(cod.getByRole("button", { name: "Oui" }));
    expect(stored()?.offer.cod).toBe(true);

    click("Préciser : Livraison");
    fireEvent.change(screen.getByLabelText("Livraison"), { target: { value: "48 h, partout" } });
    click("Enregistrer");
    expect(stored()?.offer.delivery).toBe("48 h, partout");
  });
});

describe("étape 4 : tes pubs", () => {
  it("garde le hook verrouillé quand on demande une autre version", async () => {
    store(atAds());
    await open("#/pub/ad-1");
    expect(screen.getByRole("heading", { name: "Prêt à filmer" })).toBeTruthy();
    const hook =
      "Je ne vais pas te promettre une peau parfaite. Je vais te montrer ce que tu achètes.";
    expect(screen.getByText(`« ${hook} »`)).toBeTruthy();

    click("Verrouiller");
    click("Autre version · v1");
    expect(stored()?.version).toBe(2);
    expect(screen.getByText(`« ${hook} »`)).toBeTruthy();
    expect(screen.getByText(/le hook est verrouillé, il n'a pas changé/)).toBeTruthy();

    click("Verrouillé");
    expect(screen.queryByText(`« ${hook} »`)).toBeNull();
  });

  it("coche les plans filmés", async () => {
    store(atAds());
    await open("#/pub/ad-1");
    const shot = screen.getByRole("checkbox", { name: /Le flacon posé/ });
    fireEvent.click(shot);
    expect(shot.getAttribute("aria-checked")).toBe("true");
    expect(stored()?.shotsDone).toEqual([0]);
  });

  it("donne trois textes à coller, et n'écrit rien en Derja à la place du commerçant", async () => {
    store(atAds());
    await open("#/pub/ad-1");
    fireEvent.click(screen.getByRole("tab", { name: "À coller" }));
    const panel = within(screen.getByRole("tabpanel", { name: "À coller" }));
    expect(panel.getAllByRole("button", { name: "Copier" })).toHaveLength(3);
    expect(panel.getByText("Commander")).toBeTruthy();

    click("Derja");
    expect(screen.getByText(/Je n'écris pas encore en Derja/)).toBeTruthy();
    expect(panel.getByText("À valider par un natif")).toBeTruthy();
    fireEvent.change(panel.getByLabelText("Ta version en Derja"), {
      target: { value: "mon brouillon" },
    });
    expect(stored()?.drafts.derja).toBe("mon brouillon");
    expect(document.querySelector(".ad-main")?.textContent).not.toMatch(/[؀-ۿ]/);
  });

  it("chiffre le plan de test en dollars, comme une hypothèse", async () => {
    store(atAds());
    await open("#/pub/ad-1");
    fireEvent.click(screen.getByRole("tab", { name: "Plan de test" }));
    const panel = within(screen.getByRole("tabpanel", { name: "Plan de test" }));
    fireEvent.click(panel.getByRole("button", { name: /^30/ }));
    expect(stored()?.budgetUsdPerDay).toBe(30);
    expect(panel.getByText(/Test de 3 à 5 jours/).textContent).toMatch(/90\s\$ à 150\s\$/);
    expect(panel.getByText("Hypothèse")).toBeTruthy();
    expect(panel.getByText("Exploiter")).toBeTruthy();
    expect(panel.getByText("Itérer")).toBeTruthy();
    expect(panel.getByText("Explorer")).toBeTruthy();
    expect(panel.getByText(/À réunir avant de la tourner/)).toBeTruthy();
    expect(panel.getByText(/règle terrain/)).toBeTruthy();
    expect(document.querySelector(".ad-main")?.textContent).not.toMatch(/\bDT\b|dinars? par jour/);

    fireEvent.change(panel.getByLabelText("Autre montant ($ par jour)"), {
      target: { value: "250" },
    });
    expect(stored()?.budgetUsdPerDay).toBe(250);
  });

  it("allonge le test quand le budget ne fait pas tourner toutes les créas ensemble", async () => {
    store(atAds());
    await open("#/pub/ad-1");
    fireEvent.click(screen.getByRole("tab", { name: "Plan de test" }));
    const panel = within(screen.getByRole("tabpanel", { name: "Plan de test" }));
    expect(panel.getByText(/Tout le test tient en 30 jours au plus/)).toBeTruthy();
    expect(panel.queryByText(/séries de/)).toBeNull();

    fireEvent.change(panel.getByLabelText("Autre montant ($ par jour)"), {
      target: { value: "10" },
    });
    expect(panel.getByText(/Test de 6 à 10 jours/).textContent).toMatch(/60\s\$ à 100\s\$/);
    expect(panel.getByText(/2 créas à la fois : 2 séries de 3 à 5 jours/)).toBeTruthy();
    expect(panel.getByText(/Série 2 · Un autre angle/)).toBeTruthy();
  });
});

describe("résultats", () => {
  it("compare le coût par commande au Break Even, sans désigner de gagnant", async () => {
    store(act(atAds(), { type: "advance" }));
    await open("#/pub/ad-1");
    expect(screen.getByRole("heading", { name: "Tu gagnes vraiment de l'argent ?" })).toBeTruthy();
    expect(screen.getByText("Pas assez de données")).toBeTruthy();

    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill("Dépense ($)", "120");
    fill("Commandes", "24");
    fill("Confirmées", "15");
    fill("Livrées", "12");
    fill("Marge par vente ($)", "30");

    expect(screen.getByText("Sous ton Break Even")).toBeTruthy();
    expect(screen.getByText("63 % · 80 %")).toBeTruthy();
    expect(screen.getByText(/Je ne désigne pas de gagnant/)).toBeTruthy();

    fill("Livrées", "20");
    expect(screen.getByRole("alert").textContent).toContain("plus de colis livrés");
    expect(screen.getByText("Pas assez de données")).toBeTruthy();
  });

  it("repart sur un nouveau terrain en gardant la fiche", async () => {
    store(act(atAds(), { type: "advance" }));
    await open("#/pub/ad-1");
    click("Préparer le prochain test");
    expect(screen.getByRole("heading", { name: "Où vas-tu te battre ?" })).toBeTruthy();
    expect(screen.getByText(/Test n° 2/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fiche 6/6" })).toBeTruthy();
  });
});
