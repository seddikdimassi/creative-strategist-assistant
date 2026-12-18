import { z } from "zod";
import { DEMO_SERUM, battlefield, demoProduct } from "../strategist/index.js";
import { adHook, adShots } from "./ads.js";
import { duelSides, promiseIssue } from "./angle.js";
import { adQuestions, answerAdQuestion, emptyFiche, tidyAnswer } from "./fiche.js";
import { emptyResults } from "./results.js";
import {
  AD_ENTRY_KINDS,
  AD_LANGUAGES,
  AD_MOMENTS,
  AD_OBJECTIVES,
  AD_SCREENS,
  SCREEN_MOMENT,
  type AdEntry,
  type AdLanguage,
  type AdObjective,
  type AdRun,
  type AdScreen,
  type CapEditKey,
  type DraftLanguage,
  type OfferTextKey,
  type ResultKey,
} from "./types.js";

/**
 * Le run du parcours v2 : un objet immuable, modifié seulement par `applyAdAction()`. L'écran ne
 * fait qu'afficher et envoyer des actions.
 */

const position = (screen: AdScreen): number => AD_SCREENS.indexOf(screen);
const furthest = (a: AdScreen, b: AdScreen): AdScreen => (position(a) >= position(b) ? a : b);

/** Budget proposé au départ, en $ par jour : de quoi tester trois créas au minimum du pack marché. */
export const DEFAULT_BUDGET_USD_PER_DAY = 15;

export function createAdRun(input: { readonly id: string; readonly now: string }): AdRun {
  return {
    id: input.id,
    createdAt: input.now,
    updatedAt: input.now,
    productId: DEMO_SERUM.id,
    screen: "product",
    reached: "product",
    entry: null,
    pageRead: false,
    objective: "sell",
    fiche: emptyFiche(),
    question: 0,
    challenged: false,
    lastAnswer: "",
    terrainId: null,
    angleId: null,
    capEdits: { audience: null, promise: null, forbidden: null },
    refusedPromise: null,
    offer: { cod: null, delivery: "", guarantee: "" },
    adLanguage: "fr",
    drafts: { derja: "", ar: "" },
    lockedHook: null,
    version: 1,
    shotsDone: [],
    budgetUsdPerDay: DEFAULT_BUDGET_USD_PER_DAY,
    results: emptyResults(),
    round: 1,
  };
}

/** Toutes les questions de l'étape « Ton client » ont une réponse. */
export function clientDone(run: Pick<AdRun, "question" | "productId">): boolean {
  return run.question >= adQuestions(demoProduct(run.productId)).length;
}

/** Ce qui manque pour passer à l'écran suivant. `false` : le bouton du bas est actif. */
export function adBlocked(run: AdRun): boolean {
  switch (run.screen) {
    case "product":
      return !run.pageRead;
    case "client":
      return !clientDone(run);
    case "terrain":
      return run.terrainId === null;
    case "duel":
      return run.angleId === null;
    default:
      return false;
  }
}

/** On peut ouvrir un écran déjà atteint, jamais sauter en avant. */
export const canOpen = (run: AdRun, screen: AdScreen): boolean =>
  position(screen) <= position(run.reached);

/** Nom affiché dans la liste : celui du produit une fois la page lue. */
export function adRunTitle(run: Pick<AdRun, "pageRead" | "productId">): string | null {
  if (!run.pageRead) return null;
  const product = demoProduct(run.productId);
  return `${product.shortName} · ${product.format}`;
}

export interface AdProgress {
  /** Étape en cours, de 1 à 5 (5 = Résultats). */
  readonly step: number;
  /** Part du parcours déjà atteinte, entre 0 et 1. */
  readonly ratio: number;
  readonly adsReady: boolean;
}

export function adProgress(run: Pick<AdRun, "screen" | "reached">): AdProgress {
  return {
    step: AD_MOMENTS.indexOf(SCREEN_MOMENT[run.screen]) + 1,
    ratio: (position(run.reached) + 1) / AD_SCREENS.length,
    adsReady: position(run.reached) >= position("ads"),
  };
}

// --- Actions ------------------------------------------------------------------------------------

export type AdAction =
  | { readonly type: "read_page"; readonly entry: AdEntry }
  | { readonly type: "set_objective"; readonly objective: AdObjective }
  /** `text: null` : « Je ne sais pas ». */
  | { readonly type: "answer"; readonly text: string | null }
  | { readonly type: "open"; readonly screen: AdScreen }
  | { readonly type: "advance" }
  | { readonly type: "back" }
  | { readonly type: "choose_terrain"; readonly id: string }
  | { readonly type: "choose_angle"; readonly id: string }
  | { readonly type: "edit_cap"; readonly key: CapEditKey; readonly value: string }
  | { readonly type: "set_cod"; readonly cod: boolean }
  | { readonly type: "set_offer_text"; readonly key: OfferTextKey; readonly value: string }
  | { readonly type: "set_ad_language"; readonly language: AdLanguage }
  | { readonly type: "set_draft"; readonly language: DraftLanguage; readonly text: string }
  | { readonly type: "toggle_hook_lock" }
  | { readonly type: "next_version" }
  | { readonly type: "toggle_shot"; readonly index: number }
  | { readonly type: "set_budget"; readonly usdPerDay: number }
  | { readonly type: "set_result"; readonly key: ResultKey; readonly value: string }
  | { readonly type: "next_test" };

/** Ce qui dépend de l'angle repart de zéro quand l'angle change. */
const freshCreative = {
  lockedHook: null,
  version: 1,
  shotsDone: [],
  refusedPromise: null,
} as const;

function reduce(run: AdRun, action: AdAction): AdRun {
  switch (action.type) {
    case "read_page": {
      const label = action.entry.label.trim().slice(0, 300);
      if (label === "") return run;
      return { ...run, entry: { kind: action.entry.kind, label }, pageRead: true };
    }
    case "set_objective":
      return { ...run, objective: action.objective };
    case "answer": {
      if (run.screen !== "client" || clientDone(run)) return run;
      const update = answerAdQuestion(run, demoProduct(run.productId), action.text);
      if (update.fiche === run.fiche && update.question === run.question) return run;
      const said = action.text === null ? "" : tidyAnswer(action.text);
      return { ...run, ...update, lastAnswer: said };
    }
    case "open":
      return canOpen(run, action.screen) ? { ...run, screen: action.screen } : run;
    case "advance": {
      if (adBlocked(run)) return run;
      const next = AD_SCREENS[position(run.screen) + 1];
      return next ? { ...run, screen: next, reached: furthest(run.reached, next) } : run;
    }
    case "back": {
      const previous = AD_SCREENS[position(run.screen) - 1];
      return previous ? { ...run, screen: previous } : run;
    }
    case "choose_terrain": {
      if (!battlefield(action.id) || action.id === run.terrainId) return run;
      return {
        ...run,
        terrainId: action.id,
        angleId: null,
        capEdits: { ...run.capEdits, promise: null },
        ...freshCreative,
        // Le terrain a changé : la suite est à refaire.
        reached: "terrain",
      };
    }
    case "choose_angle": {
      const offered = duelSides(run).some((side) => side.angle.id === action.id);
      if (!offered || action.id === run.angleId) return run;
      return {
        ...run,
        angleId: action.id,
        capEdits: { ...run.capEdits, promise: null },
        ...freshCreative,
        reached: "duel",
      };
    }
    case "edit_cap": {
      const value = action.value.trim().replace(/\s+/g, " ").slice(0, 240);
      if (action.key === "promise" && value !== "") {
        const refused = promiseIssue(value);
        if (refused !== null) return { ...run, refusedPromise: refused };
      }
      return {
        ...run,
        capEdits: { ...run.capEdits, [action.key]: value === "" ? null : value },
        refusedPromise: action.key === "promise" ? null : run.refusedPromise,
      };
    }
    case "set_cod":
      return { ...run, offer: { ...run.offer, cod: action.cod } };
    case "set_offer_text":
      return {
        ...run,
        offer: {
          ...run.offer,
          [action.key]: action.value.trim().replace(/\s+/g, " ").slice(0, 120),
        },
      };
    case "set_ad_language":
      return { ...run, adLanguage: action.language };
    case "set_draft":
      return {
        ...run,
        drafts: { ...run.drafts, [action.language]: action.text.slice(0, 2000) },
      };
    case "toggle_hook_lock":
      return { ...run, lockedHook: run.lockedHook === null ? adHook(run) : null };
    case "next_version":
      return run.angleId === null ? run : { ...run, version: run.version + 1 };
    case "toggle_shot": {
      if (action.index < 0 || action.index >= adShots(run).length) return run;
      const done = run.shotsDone.includes(action.index);
      return {
        ...run,
        shotsDone: done
          ? run.shotsDone.filter((index) => index !== action.index)
          : [...run.shotsDone, action.index].sort((a, b) => a - b),
      };
    }
    case "set_budget": {
      const value = Math.round(action.usdPerDay * 100) / 100;
      return Number.isFinite(value) && value > 0 && value <= 100_000
        ? { ...run, budgetUsdPerDay: value }
        : run;
    }
    case "set_result":
      return {
        ...run,
        results: { ...run.results, [action.key]: action.value.slice(0, 12) },
      };
    case "next_test":
      // On garde la fiche et l'offre ; on choisit un nouveau terrain et un nouvel angle.
      return {
        ...run,
        screen: "terrain",
        reached: "terrain",
        terrainId: null,
        angleId: null,
        capEdits: { ...run.capEdits, promise: null },
        ...freshCreative,
        results: emptyResults(),
        round: run.round + 1,
      };
  }
}

/** Applique une action. Si rien ne change, rend le même objet (et ne touche pas à la date). */
export function applyAdAction(run: AdRun, action: AdAction, now: string): AdRun {
  const next = reduce(run, action);
  return next === run ? run : { ...next, updatedAt: now };
}

// --- Enregistrement -----------------------------------------------------------------------------

/** À incrémenter quand la forme d'un run change : les anciennes sessions sont alors ignorées. */
export const AD_RUN_SCHEMA_VERSION = 1;

const answerSchema = z
  .strictObject({ text: z.string(), status: z.enum(["confirmed", "hypothesis"]) })
  .nullable();

const adRunSchema = z.strictObject({
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  productId: z.string(),
  screen: z.enum(AD_SCREENS),
  reached: z.enum(AD_SCREENS),
  entry: z.strictObject({ kind: z.enum(AD_ENTRY_KINDS), label: z.string() }).nullable(),
  pageRead: z.boolean(),
  objective: z.enum(AD_OBJECTIVES),
  fiche: z.strictObject({
    audience: answerSchema,
    problem: answerSchema,
    situation: answerSchema,
    objection: answerSchema,
    proof: answerSchema,
    forbidden: answerSchema,
  }),
  question: z.number().int().min(0),
  challenged: z.boolean(),
  lastAnswer: z.string(),
  terrainId: z.string().nullable(),
  angleId: z.string().nullable(),
  capEdits: z.strictObject({
    audience: z.string().nullable(),
    promise: z.string().nullable(),
    forbidden: z.string().nullable(),
  }),
  refusedPromise: z.string().nullable(),
  offer: z.strictObject({
    cod: z.boolean().nullable(),
    delivery: z.string(),
    guarantee: z.string(),
  }),
  adLanguage: z.enum(AD_LANGUAGES),
  drafts: z.strictObject({ derja: z.string(), ar: z.string() }),
  lockedHook: z.string().nullable(),
  version: z.number().int().min(1),
  shotsDone: z.array(z.number().int().min(0)),
  budgetUsdPerDay: z.number().positive(),
  results: z.strictObject({
    spend: z.string(),
    orders: z.string(),
    confirmed: z.string(),
    delivered: z.string(),
    margin: z.string(),
  }),
  round: z.number().int().min(1),
}) satisfies z.ZodType<AdRun>;

export function serializeAdRuns(runs: readonly AdRun[]): string {
  return JSON.stringify({ version: AD_RUN_SCHEMA_VERSION, runs });
}

/** Relit des runs enregistrés. Ce qui est illisible ou d'une autre version est ignoré, sans erreur. */
export function parseAdRuns(raw: string | null): AdRun[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return [];
    const { version, runs } = parsed as { version?: unknown; runs?: unknown };
    if (version !== AD_RUN_SCHEMA_VERSION || !Array.isArray(runs)) return [];
    return runs.flatMap((run) => {
      const result = adRunSchema.safeParse(run);
      return result.success ? [result.data] : [];
    });
  } catch {
    return [];
  }
}
