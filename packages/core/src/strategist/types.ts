/**
 * Parcours « Start Creative » (PRD v2, 07/12/2026) : types du Creative Run.
 * Phase 1 : prototype à données de démonstration. Tout est en TypeScript pur et sérialisable en JSON,
 * pour pouvoir enregistrer la session dans le navigateur aujourd'hui et en base plus tard.
 */

// --- Réglages du strategist ---------------------------------------------------------------------

export const STRATEGIST_MODES = ["classic", "growth", "wild"] as const;
export type StrategistMode = (typeof STRATEGIST_MODES)[number];

export const MODE_LABELS: Readonly<Record<StrategistMode, string>> = {
  classic: "Classic Strategist",
  growth: "Growth Strategist",
  wild: "Go Wild",
};

/** Chaque mode expliqué en clair : les commerçants ne connaissent pas ce jargon. */
export const MODE_NOTES: Readonly<Record<StrategistMode, string>> = {
  classic: "Des angles sûrs, faciles à tourner et à défendre.",
  growth: "Un cran d'audace en plus, pour apprendre plus vite.",
  wild: "Des contre-pieds assumés, toujours dans les règles.",
};

/** Niveau d'audace d'un angle : 1 = le plus sûr, 4 = le plus audacieux. */
export type Audacity = 1 | 2 | 3 | 4;

export const AUDACITY_LABELS: Readonly<Record<Audacity, string>> = {
  1: "Sûr",
  2: "Classic",
  3: "Growth",
  4: "Go Wild",
};

/** Audace maximale proposée par l'Angle Lab selon le mode. */
export const MODE_MAX_AUDACITY: Readonly<Record<StrategistMode, Audacity>> = {
  classic: 2,
  growth: 3,
  wild: 4,
};

export const CHALLENGE_LEVELS = ["soft", "direct", "very_direct"] as const;
export type ChallengeLevel = (typeof CHALLENGE_LEVELS)[number];

export const CHALLENGE_LABELS: Readonly<Record<ChallengeLevel, string>> = {
  soft: "Doux",
  direct: "Direct",
  very_direct: "Très direct",
};

export const CHALLENGE_NOTES: Readonly<Record<ChallengeLevel, string>> = {
  soft: "Il te reprend seulement quand c'est nécessaire, avec tact.",
  direct: "Il te dit quand une réponse est trop vague.",
  very_direct: "Il ne laisse rien passer et le dit sans détour.",
};

// --- Étapes -------------------------------------------------------------------------------------

export const RUN_STEPS = [
  "mission",
  "analysis",
  "diagnostic",
  "battlefield",
  "angle_lab",
  "battle",
  "concept",
  "engine",
  "budget",
  "launch",
  "learning",
] as const;
export type RunStep = (typeof RUN_STEPS)[number];

export const STEP_LABELS: Readonly<Record<RunStep, string>> = {
  mission: "Mission",
  analysis: "Analyse du produit",
  diagnostic: "Diagnostic",
  battlefield: "Battlefield",
  angle_lab: "Angle Lab",
  battle: "Creative Battle",
  concept: "Concept Builder",
  engine: "Creative Prompt Engine",
  budget: "Budget & Portfolio",
  launch: "Launch Brief",
  learning: "Learning Round",
};

/** Chaque étape en une phrase simple, affichée sous son titre. */
export const STEP_NOTES: Readonly<Record<RunStep, string>> = {
  mission: "Ce que tu veux obtenir, avec quels moyens.",
  analysis: "Ce que ta page dit, promet, et ne dit pas.",
  diagnostic: "Quelques questions pour comprendre qui achète, et pourquoi.",
  battlefield: "Le terrain : la situation d'achat sur laquelle tu vas te battre.",
  angle_lab: "L'angle : la façon d'aborder ce terrain.",
  battle: "Deux angles face à face. Tu choisis lequel tester en premier.",
  concept: "Le concept : l'idée de la pub, guidée par ton Creative North Star.",
  engine: "Tout ce qu'il faut pour produire : textes, script, plans, prompts.",
  budget: "Combien de créas tester, et le rôle de chacune.",
  launch: "La fiche à remettre à la personne qui tourne et qui lance.",
  learning: "Tes résultats, lus sans conclure trop vite.",
};

// --- Ce que l'assistant comprend ----------------------------------------------------------------

/** D'où vient chaque information affichée au commerçant. */
export const KNOWLEDGE_STATUSES = [
  "observed",
  "confirmed",
  "deduced",
  "hypothesis",
  "unknown",
  "risk",
] as const;
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];

export const KNOWLEDGE_LABELS: Readonly<Record<KnowledgeStatus, string>> = {
  observed: "Observé sur la page",
  confirmed: "Confirmé par toi",
  deduced: "Déduit",
  hypothesis: "Hypothèse",
  unknown: "Inconnu",
  risk: "Risque à vérifier",
};

export const CARD_IDS = [
  "audience",
  "situation",
  "problem",
  "desire",
  "objection",
  "differentiation",
  "proof",
  "risk",
] as const;
export type CardId = (typeof CARD_IDS)[number];

export const CARD_LABELS: Readonly<Record<CardId, string>> = {
  audience: "Audience",
  situation: "Situation",
  problem: "Problème",
  desire: "Désir",
  objection: "Objection",
  differentiation: "Différenciation",
  proof: "Preuve",
  risk: "Risque",
};

export interface KnowledgeCard {
  readonly status: KnowledgeStatus;
  /** `null` tant que rien n'est su. */
  readonly text: string | null;
  /** Précision de l'assistant (ce qu'il faut vérifier, pourquoi c'est une hypothèse…). */
  readonly note: string | null;
}

export type KnowledgeCards = Readonly<Record<CardId, KnowledgeCard>>;

// --- Entrée produit -----------------------------------------------------------------------------

export const ENTRY_KINDS = ["image", "link", "category"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const CATEGORIES = [
  { id: "cosmetics", label: "Cosmétiques et soins" },
  { id: "supplements", label: "Compléments alimentaires et nutrition bien-être" },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"];

export interface ProductEntry {
  readonly kind: EntryKind;
  /** Nom du fichier, lien collé ou libellé de la catégorie : ce que le commerçant a donné. */
  readonly label: string;
  readonly category: CategoryId;
}

// --- Mission ------------------------------------------------------------------------------------

export const OBJECTIVES = ["sell", "launch", "relaunch", "learn"] as const;
export type Objective = (typeof OBJECTIVES)[number];
export const OBJECTIVE_LABELS: Readonly<Record<Objective, string>> = {
  sell: "Vendre",
  launch: "Lancer",
  relaunch: "Relancer",
  learn: "Apprendre",
};

export const DEADLINES = ["week", "month", "explore"] as const;
export type Deadline = (typeof DEADLINES)[number];
export const DEADLINE_LABELS: Readonly<Record<Deadline, string>> = {
  week: "Cette semaine",
  month: "Ce mois",
  explore: "Exploration",
};

export const RESOURCES = ["phone", "ugc", "designer", "studio", "team"] as const;
export type Resource = (typeof RESOURCES)[number];
export const RESOURCE_LABELS: Readonly<Record<Resource, string>> = {
  phone: "Téléphone seul",
  ugc: "UGC",
  designer: "Designer",
  studio: "Studio",
  team: "Équipe",
};

/** Budget total du test, en dollars (monnaie des montants de l'outil), ou pas encore décidé. */
export type BudgetChoice =
  { readonly kind: "amount"; readonly usd: number } | { readonly kind: "unknown" };

export interface Mission {
  readonly objective: Objective;
  readonly budget: BudgetChoice;
  readonly deadline: Deadline;
  readonly resources: Resource;
}

// --- Diagnostic ---------------------------------------------------------------------------------

export interface ChatTurn {
  readonly from: "assistant" | "user";
  readonly text: string;
  /** `challenge` : l'assistant conteste la réponse au lieu de l'enregistrer. */
  readonly kind: "intro" | "question" | "challenge" | "note" | "answer";
  /** Réponses proposées, à cocher. */
  readonly suggestions: readonly string[];
}

export interface DiagnosticState {
  readonly turns: readonly ChatTurn[];
  /** Question en cours : son index, et la contestation ouverte s'il y en a une. */
  readonly questionIndex: number;
  readonly pending: { readonly checkId: string; readonly firstAnswer: string } | null;
  readonly done: boolean;
}

// --- Concept, verrous, langues ------------------------------------------------------------------

export const HOOK_TONES = ["simple", "direct", "funny", "premium"] as const;
export type HookTone = (typeof HOOK_TONES)[number];
export const TONE_LABELS: Readonly<Record<HookTone, string>> = {
  simple: "Simple",
  direct: "Direct",
  funny: "Drôle",
  premium: "Premium",
};

export const LOCK_KEYS = [
  "angle",
  "hook",
  "promise",
  "product",
  "language",
  "tone",
  "forbidden",
] as const;
export type LockKey = (typeof LOCK_KEYS)[number];
export const LOCK_LABELS: Readonly<Record<LockKey, string>> = {
  angle: "Angle",
  hook: "Hook",
  promise: "Promesse",
  product: "Produit et mise en scène",
  language: "Langue",
  tone: "Ton",
  forbidden: "Éléments interdits",
};
/** Verrous qu'on ne peut pas ouvrir : ils viennent du Creative North Star et de la conformité. */
export const FIXED_LOCKS: readonly LockKey[] = ["angle", "forbidden"];

export const LANGUAGES = ["fr", "derja", "ar"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_LABELS: Readonly<Record<Language, string>> = {
  fr: "Français",
  derja: "Derja tunisienne",
  ar: "Arabe",
};

export const DURATIONS = [15, 30] as const;
export type Duration = (typeof DURATIONS)[number];

export interface ConceptState {
  readonly tone: HookTone;
  /** Texte du hook, tel qu'il sera tourné. */
  readonly hook: string;
  /** Le commerçant a réécrit le hook lui-même. */
  readonly hookEdited: boolean;
  /** Formulation de la promesse dans la pub (toujours dans le cadre de la promesse autorisée). */
  readonly promiseTake: number;
  /** Mise en scène du produit. */
  readonly staging: number;
  readonly duration: Duration;
  readonly language: Language;
  readonly arabicRequested: boolean;
  /** Versions écrites par le commerçant : jamais générées, toujours « à faire relire ». */
  readonly derjaDraft: string;
  readonly arabicDraft: string;
  readonly locks: Readonly<Record<LockKey, boolean>>;
  /** Nombre de régénérations, et ce que la dernière a changé (ou refusé de changer). */
  readonly take: number;
  readonly lastChanges: readonly string[];
}

export const NORTH_STAR_KEYS = [
  "audience",
  "situation",
  "problem",
  "tension",
  "angle",
  "promise",
  "proofs",
  "avoid",
  "audacity",
] as const;
export type NorthStarKey = (typeof NORTH_STAR_KEYS)[number];
export const NORTH_STAR_LABELS: Readonly<Record<NorthStarKey, string>> = {
  audience: "Audience",
  situation: "Situation",
  problem: "Problème",
  tension: "Tension",
  angle: "Angle",
  promise: "Promesse autorisée",
  proofs: "Preuves disponibles",
  avoid: "Ce qu'il faut éviter",
  audacity: "Niveau d'audace",
};

/** Creative North Star : le cap de toutes les créas. Seul le commerçant peut le modifier. */
export type NorthStar = Readonly<Record<NorthStarKey, string>>;

// --- Learning Round -----------------------------------------------------------------------------

/** Résultats saisis à la main pour une créa. `null` = pas encore saisi. */
export interface CreativeResult {
  readonly spendUsd: number | null;
  readonly impressions: number | null;
  /** Part des personnes qui regardent au-delà de 3 secondes, en %. */
  readonly hookRate: number | null;
  /** Taux de clic, en %. */
  readonly ctr: number | null;
  readonly addToCart: number | null;
  readonly purchases: number | null;
}

// --- Creative Run -------------------------------------------------------------------------------

export interface CreativeRun {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Produit de démonstration chargé (phase 1 : un seul exemple). */
  readonly productId: string;
  readonly entry: ProductEntry;
  readonly mode: StrategistMode;
  readonly challenge: ChallengeLevel;
  readonly step: RunStep;
  /** Étape la plus avancée atteinte : on peut revenir en arrière et y retourner. */
  readonly reached: RunStep;
  readonly mission: Mission | null;
  readonly cards: KnowledgeCards;
  readonly diagnostic: DiagnosticState;
  readonly battlefieldId: string | null;
  /** Dernière réponse de l'assistant à « Challenge ce choix ». */
  readonly battlefieldChallenge: string | null;
  /** Les deux angles envoyés en Creative Battle. */
  readonly shortlist: readonly string[];
  readonly angleId: string | null;
  /** Champs du North Star réécrits par le commerçant. */
  readonly northStarEdits: Partial<Readonly<Record<NorthStarKey, string>>>;
  readonly concept: ConceptState | null;
  readonly results: Readonly<Record<string, CreativeResult>>;
  readonly nextTestUnlocked: boolean;
}
