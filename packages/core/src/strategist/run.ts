import { formatUsd } from "../market/budget.js";
import { challengeBattlefield, suggestedShortlist } from "./angles.js";
import {
  editHook,
  initialConcept,
  regenerate,
  setLanguage,
  setTone,
  toggleLock,
} from "./creative.js";
import {
  DEMO_SERUM,
  angle as findAngle,
  battlefield,
  demoProduct,
  initialCards,
  type DemoProduct,
} from "./demo.js";
import { answerDiagnostic, emptyDiagnostic, startDiagnostic } from "./diagnostic.js";
import { EMPTY_RESULT } from "./learning.js";
import {
  CHALLENGE_LEVELS,
  RUN_STEPS,
  STRATEGIST_MODES,
  type BudgetChoice,
  type ChallengeLevel,
  type CreativeResult,
  type CreativeRun,
  type Duration,
  type Language,
  type LockKey,
  type Mission,
  type NorthStarKey,
  type ProductEntry,
  type RunStep,
  type StrategistMode,
  type HookTone,
} from "./types.js";

/**
 * Le Creative Run : une session de travail, du produit au Learning Round.
 * État immuable et sérialisable ; chaque action rend un nouveau run. Aucune action ne bloque :
 * ce qui manque reste une hypothèse.
 */

export interface NewRun {
  readonly id: string;
  readonly now: string;
  readonly entry: ProductEntry;
  readonly mode: StrategistMode;
  readonly challenge: ChallengeLevel;
  /** Numéro du run pour ce commerçant, à partir de 1. */
  readonly number: number;
}

export function createRun(input: NewRun): CreativeRun {
  const product = DEMO_SERUM;
  return {
    id: input.id,
    name: `${product.shortName} · Creative Run ${input.number}`,
    createdAt: input.now,
    updatedAt: input.now,
    productId: product.id,
    entry: input.entry,
    mode: input.mode,
    challenge: input.challenge,
    step: "mission",
    reached: "mission",
    mission: null,
    cards: initialCards(product),
    diagnostic: emptyDiagnostic(),
    battlefieldId: null,
    battlefieldChallenge: null,
    shortlist: [],
    angleId: null,
    northStarEdits: {},
    concept: null,
    results: {},
    nextTestUnlocked: false,
  };
}

// --- Mission ------------------------------------------------------------------------------------

/** Budgets de test proposés, en dollars. Une saisie libre reste possible. */
export const MISSION_BUDGETS: readonly number[] = [50, 100, 200, 400];

export const DEFAULT_MISSION: Mission = {
  objective: "sell",
  budget: { kind: "amount", usd: 100 },
  deadline: "week",
  resources: "phone",
};

const OBJECTIVE_PHRASE: Readonly<Record<Mission["objective"], string>> = {
  sell: "vendre",
  launch: "lancer",
  relaunch: "relancer",
  learn: "apprendre ce qui marche pour",
};
const DEADLINE_PHRASE: Readonly<Record<Mission["deadline"], string>> = {
  week: "cette semaine",
  month: "ce mois-ci",
  explore: "sans date limite",
};
const RESOURCE_PHRASE: Readonly<Record<Mission["resources"], string>> = {
  phone: "des vidéos tournées au téléphone",
  ugc: "des vidéos tournées par des créateurs (UGC)",
  designer: "l'aide d'un designer",
  studio: "un tournage en studio",
  team: "une équipe pour produire",
};

/** L'assistant reformule la Mission tout de suite : le commerçant voit qu'il a été compris. */
export function missionSummary(mission: Mission, product: DemoProduct): string {
  const what = `${OBJECTIVE_PHRASE[mission.objective]} le sérum ${product.shortName} ${DEADLINE_PHRASE[mission.deadline]}`;
  const means =
    mission.budget.kind === "amount"
      ? ` avec ${formatUsd(mission.budget.usd)} et ${RESOURCE_PHRASE[mission.resources]}`
      : `, sans budget fixé pour l'instant, avec ${RESOURCE_PHRASE[mission.resources]}`;
  const noProof = "éviter les idées qui demandent une preuve que tu n'as pas";
  const plan =
    mission.resources === "phone"
      ? `Je vais privilégier des concepts rapides à produire et ${noProof}.`
      : mission.resources === "ugc"
        ? `Je vais privilégier des concepts qu'un créateur peut tourner seul, et ${noProof}.`
        : `Tu as des moyens de production : je peux proposer des concepts plus travaillés, mais je vais toujours ${noProof}.`;
  const extra =
    mission.objective === "learn"
      ? " L'objectif est d'apprendre : je regarderai d'abord l'attention et les clics, pas les ventes."
      : mission.deadline === "explore"
        ? " Comme rien ne presse, on pourra tester un angle plus audacieux."
        : "";
  return `Tu veux trouver un angle pour ${what}${means}. ${plan}${extra}`;
}

// --- Navigation ---------------------------------------------------------------------------------

const indexOf = (step: RunStep): number => RUN_STEPS.indexOf(step);

/** Le bouton principal de chaque écran : un seul, toujours le même endroit. */
export const STEP_CTA: Readonly<Record<RunStep, string>> = {
  mission: "Voir l'analyse du produit",
  analysis: "Commencer le diagnostic",
  diagnostic: "Choisir mon battlefield",
  battlefield: "Ouvrir l'Angle Lab",
  angle_lab: "Lancer la Creative Battle",
  battle: "Construire le concept",
  concept: "Ouvrir le Creative Prompt Engine",
  engine: "Passer au Budget & Portfolio",
  budget: "Préparer mon Launch Brief",
  launch: "Ouvrir le Learning Round",
  learning: "Débloquer le prochain test",
};

/** Ce qu'il manque pour passer à la suite, ou `null` si rien ne manque. */
export function blocker(run: CreativeRun): string | null {
  switch (run.step) {
    case "mission":
      return run.mission ? null : "Complète ta Mission : objectif, budget, délai et ressources.";
    case "battlefield":
      return run.battlefieldId ? null : "Choisis un battlefield.";
    case "angle_lab":
      return run.shortlist.length === 2 ? null : "Garde deux angles pour la Creative Battle.";
    case "battle":
      return run.angleId ? null : "Choisis l'angle à tester en premier.";
    default:
      return null;
  }
}

export interface Progress {
  /** Position de l'étape en cours, à partir de 1. */
  readonly position: number;
  readonly total: number;
  readonly percent: number;
}

export function runProgress(run: CreativeRun): Progress {
  const position = indexOf(run.step) + 1;
  return {
    position,
    total: RUN_STEPS.length,
    percent: Math.round((position / RUN_STEPS.length) * 100),
  };
}

export const canVisit = (run: CreativeRun, step: RunStep): boolean =>
  indexOf(step) <= indexOf(run.reached);

function enter(run: CreativeRun, step: RunStep): CreativeRun {
  const reached = indexOf(step) > indexOf(run.reached) ? step : run.reached;
  let next: CreativeRun = { ...run, step, reached };
  if (step === "diagnostic") {
    next = {
      ...next,
      ...startDiagnostic({
        product: demoProduct(next.productId),
        challenge: next.challenge,
        cards: next.cards,
        diagnostic: next.diagnostic,
      }),
    };
  }
  if (step === "angle_lab" && next.shortlist.length === 0) {
    next = { ...next, shortlist: suggestedShortlist(next.battlefieldId, next.mode) };
  }
  return next;
}

/** Tout ce qui dépend de l'angle repart de zéro quand l'angle ou le terrain change. */
const NO_ANGLE = {
  angleId: null,
  northStarEdits: {},
  concept: null,
  results: {},
  nextTestUnlocked: false,
} as const;

function backTo(run: CreativeRun, step: RunStep): RunStep {
  return indexOf(run.reached) > indexOf(step) ? step : run.reached;
}

// --- Actions ------------------------------------------------------------------------------------

export type RunAction =
  | {
      readonly type: "set_settings";
      readonly mode?: StrategistMode;
      readonly challenge?: ChallengeLevel;
    }
  | { readonly type: "set_mission"; readonly mission: Mission }
  | { readonly type: "set_budget"; readonly budget: BudgetChoice }
  | { readonly type: "go"; readonly step: RunStep }
  | { readonly type: "advance" }
  | { readonly type: "answer"; readonly text: string }
  | { readonly type: "choose_battlefield"; readonly id: string }
  | { readonly type: "challenge_battlefield" }
  | { readonly type: "toggle_shortlist"; readonly angleId: string }
  | { readonly type: "pick_angle"; readonly angleId: string }
  | { readonly type: "edit_north_star"; readonly key: NorthStarKey; readonly value: string }
  | { readonly type: "set_tone"; readonly tone: HookTone }
  | { readonly type: "edit_hook"; readonly text: string }
  | { readonly type: "toggle_lock"; readonly key: LockKey }
  | { readonly type: "regenerate" }
  | { readonly type: "set_language"; readonly language: Language }
  | { readonly type: "set_duration"; readonly duration: Duration }
  | { readonly type: "set_draft"; readonly language: "derja" | "ar"; readonly text: string }
  | { readonly type: "request_arabic"; readonly requested: boolean }
  | {
      readonly type: "set_result";
      readonly id: string;
      readonly key: keyof CreativeResult;
      readonly value: number | null;
    }
  | { readonly type: "unlock_next_test" };

function reduce(run: CreativeRun, action: RunAction): CreativeRun {
  switch (action.type) {
    case "set_settings": {
      const mode = action.mode ?? run.mode;
      const next = { ...run, mode, challenge: action.challenge ?? run.challenge };
      // Tant que l'angle n'est pas choisi, le mode redéfinit les deux angles proposés à la Battle.
      return mode !== run.mode && run.angleId === null && run.battlefieldId !== null
        ? { ...next, shortlist: suggestedShortlist(run.battlefieldId, mode) }
        : next;
    }
    case "set_mission":
      return { ...run, mission: action.mission };
    case "set_budget":
      return run.mission ? { ...run, mission: { ...run.mission, budget: action.budget } } : run;
    case "go":
      return canVisit(run, action.step) ? enter(run, action.step) : run;
    case "advance": {
      const next = RUN_STEPS[indexOf(run.step) + 1];
      return next && blocker(run) === null ? enter(run, next) : run;
    }
    case "answer":
      return {
        ...run,
        ...answerDiagnostic(
          {
            product: demoProduct(run.productId),
            challenge: run.challenge,
            cards: run.cards,
            diagnostic: run.diagnostic,
          },
          action.text,
        ),
      };
    case "choose_battlefield": {
      if (!battlefield(action.id) || action.id === run.battlefieldId) return run;
      return {
        ...run,
        ...NO_ANGLE,
        battlefieldId: action.id,
        battlefieldChallenge: null,
        shortlist: suggestedShortlist(action.id, run.mode),
        reached: backTo(run, "battlefield"),
      };
    }
    case "challenge_battlefield":
      return run.battlefieldId
        ? {
            ...run,
            battlefieldChallenge: challengeBattlefield(run.battlefieldId, run.cards, run.challenge),
          }
        : run;
    case "toggle_shortlist": {
      const picked = findAngle(action.angleId);
      if (!picked || picked.battlefieldId !== run.battlefieldId) return run;
      const shortlist = run.shortlist.includes(picked.id)
        ? run.shortlist.filter((id) => id !== picked.id)
        : [...run.shortlist, picked.id].slice(-2);
      return { ...run, ...NO_ANGLE, shortlist, reached: backTo(run, "angle_lab") };
    }
    case "pick_angle": {
      const picked = findAngle(action.angleId);
      if (!picked || picked.battlefieldId !== run.battlefieldId) return run;
      if (picked.id === run.angleId) return run;
      // Un angle choisi hors de la Battle (« plus audacieux ») y entre face à l'ancien.
      const shortlist = run.shortlist.includes(picked.id)
        ? run.shortlist
        : [run.angleId ?? run.shortlist[0] ?? picked.id, picked.id];
      return {
        ...run,
        ...NO_ANGLE,
        shortlist,
        angleId: picked.id,
        concept: initialConcept(picked, run.mode),
      };
    }
    case "edit_north_star": {
      const value = action.value.trim();
      const rest = Object.fromEntries(
        Object.entries(run.northStarEdits).filter(([key]) => key !== action.key),
      );
      return { ...run, northStarEdits: value === "" ? rest : { ...rest, [action.key]: value } };
    }
    case "unlock_next_test":
      return { ...run, nextTestUnlocked: true };
    case "set_result": {
      const value =
        action.value !== null && Number.isFinite(action.value) && action.value >= 0
          ? action.value
          : null;
      return {
        ...run,
        results: {
          ...run.results,
          [action.id]: { ...(run.results[action.id] ?? EMPTY_RESULT), [action.key]: value },
        },
      };
    }
    default:
      break;
  }

  // Actions du concept : elles demandent un angle et un concept.
  const picked = findAngle(run.angleId);
  const { concept } = run;
  if (!picked || !concept) return run;
  switch (action.type) {
    case "set_tone":
      return { ...run, concept: setTone(concept, picked, action.tone) };
    case "edit_hook":
      return { ...run, concept: editHook(concept, action.text) };
    case "toggle_lock":
      return { ...run, concept: toggleLock(concept, action.key) };
    case "regenerate":
      return { ...run, concept: regenerate(concept, picked) };
    case "set_language":
      return { ...run, concept: setLanguage(concept, action.language) };
    case "set_duration":
      return { ...run, concept: { ...concept, duration: action.duration } };
    case "set_draft":
      return {
        ...run,
        concept:
          action.language === "derja"
            ? { ...concept, derjaDraft: action.text }
            : { ...concept, arabicDraft: action.text, arabicRequested: true },
      };
    case "request_arabic":
      return { ...run, concept: { ...concept, arabicRequested: action.requested } };
    default:
      return run;
  }
}

/** Applique une action et date la modification. */
export function applyRunAction(run: CreativeRun, action: RunAction, now: string): CreativeRun {
  const next = reduce(run, action);
  return next === run ? run : { ...next, updatedAt: now };
}

// --- Enregistrement de la session ---------------------------------------------------------------

/** À incrémenter quand la forme d'un run change : les anciennes sessions sont alors ignorées. */
export const RUN_SCHEMA_VERSION = 1;

function isRun(value: unknown): value is CreativeRun {
  if (typeof value !== "object" || value === null) return false;
  const run = value as Partial<Record<keyof CreativeRun, unknown>>;
  return (
    typeof run.id === "string" &&
    typeof run.name === "string" &&
    typeof run.updatedAt === "string" &&
    RUN_STEPS.includes(run.step as RunStep) &&
    RUN_STEPS.includes(run.reached as RunStep) &&
    STRATEGIST_MODES.includes(run.mode as StrategistMode) &&
    CHALLENGE_LEVELS.includes(run.challenge as ChallengeLevel) &&
    typeof run.cards === "object" &&
    run.cards !== null &&
    typeof run.diagnostic === "object" &&
    run.diagnostic !== null &&
    Array.isArray(run.shortlist) &&
    typeof run.results === "object" &&
    run.results !== null
  );
}

export function serializeRuns(runs: readonly CreativeRun[]): string {
  return JSON.stringify({ version: RUN_SCHEMA_VERSION, runs });
}

/** Relit des runs enregistrés. Tout ce qui est illisible ou d'une autre version est ignoré, sans erreur. */
export function parseRuns(raw: string | null): CreativeRun[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return [];
    const { version, runs } = parsed as { version?: unknown; runs?: unknown };
    if (version !== RUN_SCHEMA_VERSION || !Array.isArray(runs)) return [];
    return runs.filter(isRun);
  } catch {
    return [];
  }
}
