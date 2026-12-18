/**
 * Parcours « Creative Strategist v2 » (PRD du 07/12/2026) : 4 étapes + Résultats, pensées pour le
 * téléphone et le paiement à la livraison. Même méthode que le parcours en 11 étapes
 * (`../strategist`), dont il réutilise l'exemple, les terrains et les angles : rien n'est envoyé à
 * une IA, tout est sérialisable en JSON pour être enregistré dans le navigateur aujourd'hui et en
 * base plus tard.
 */

// --- Écrans et étapes ---------------------------------------------------------------------------

/** Les écrans, dans l'ordre. L'étape « Ton angle » en compte trois : terrain, duel, cap. */
export const AD_SCREENS = [
  "product",
  "client",
  "terrain",
  "duel",
  "cap",
  "ads",
  "results",
] as const;
export type AdScreen = (typeof AD_SCREENS)[number];

/** Les cinq segments de la barre de progression. */
export const AD_MOMENTS = ["product", "client", "angle", "ads", "results"] as const;
export type AdMoment = (typeof AD_MOMENTS)[number];

export const SCREEN_MOMENT: Readonly<Record<AdScreen, AdMoment>> = {
  product: "product",
  client: "client",
  terrain: "angle",
  duel: "angle",
  cap: "angle",
  ads: "ads",
  results: "results",
};

// --- Ce que j'ai compris ------------------------------------------------------------------------

export const FICHE_SLOTS = [
  "audience",
  "problem",
  "situation",
  "objection",
  "proof",
  "forbidden",
] as const;
export type FicheSlot = (typeof FICHE_SLOTS)[number];

/** D'où vient une ligne de la fiche. Rien n'est jamais présenté comme sûr sans l'être. */
export type FicheStatus = "confirmed" | "deduced" | "hypothesis" | "unknown";

/** Réponse du commerçant, ou hypothèse retenue quand il ne sait pas. */
export interface FicheAnswer {
  readonly text: string;
  readonly status: "confirmed" | "hypothesis";
}

export type Fiche = Readonly<Record<FicheSlot, FicheAnswer | null>>;

// --- Étape 1 : produit --------------------------------------------------------------------------

export const AD_ENTRY_KINDS = ["link", "photo", "category"] as const;
export type AdEntryKind = (typeof AD_ENTRY_KINDS)[number];

/** Ce que le commerçant a donné pour commencer : un lien, le nom d'une photo ou une catégorie. */
export interface AdEntry {
  readonly kind: AdEntryKind;
  readonly label: string;
}

export const AD_OBJECTIVES = ["sell", "launch", "relaunch"] as const;
export type AdObjective = (typeof AD_OBJECTIVES)[number];

// --- Étape 3 : cap et offre ---------------------------------------------------------------------

export const CAP_KEYS = ["audience", "terrain", "angle", "promise", "forbidden"] as const;
export type CapKey = (typeof CAP_KEYS)[number];

/** Lignes du cap que le commerçant réécrit lui-même. Terrain et angle se changent en revenant en arrière. */
export const CAP_EDIT_KEYS = ["audience", "promise", "forbidden"] as const;
export type CapEditKey = (typeof CAP_EDIT_KEYS)[number];
export type CapEdits = Readonly<Record<CapEditKey, string | null>>;

/**
 * L'offre : ce que la cliente reçoit et comment elle paie. Seul le prix est lu sur la page ; le
 * reste est inconnu tant que le commerçant ne l'a pas dit, et n'apparaît dans aucune pub avant.
 */
export interface AdOffer {
  /** Paiement à la livraison : `null` tant que le commerçant n'a pas répondu. */
  readonly cod: boolean | null;
  readonly delivery: string;
  readonly guarantee: string;
}
export const OFFER_TEXT_KEYS = ["delivery", "guarantee"] as const;
export type OfferTextKey = (typeof OFFER_TEXT_KEYS)[number];

// --- Étape 4 : pubs -----------------------------------------------------------------------------

export const AD_LANGUAGES = ["fr", "derja", "ar"] as const;
export type AdLanguage = (typeof AD_LANGUAGES)[number];
/** Langues que l'outil n'écrit pas : le commerçant rédige, un natif relit. */
export type DraftLanguage = Exclude<AdLanguage, "fr">;

// --- Résultats ----------------------------------------------------------------------------------

export const RESULT_KEYS = ["spend", "orders", "confirmed", "delivered", "margin"] as const;
export type ResultKey = (typeof RESULT_KEYS)[number];
/** Tel que saisi : on garde le texte pour ne pas gêner la frappe (« 12, »). */
export type ResultsDraft = Readonly<Record<ResultKey, string>>;

// --- Le run -------------------------------------------------------------------------------------

export interface AdRun {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Produit de démonstration chargé (un seul exemple pour l'instant). */
  readonly productId: string;
  readonly screen: AdScreen;
  /** Écran le plus avancé atteint : on peut revenir en arrière et y retourner. */
  readonly reached: AdScreen;
  /** `null` tant que rien n'a été donné. */
  readonly entry: AdEntry | null;
  readonly pageRead: boolean;
  readonly objective: AdObjective;
  readonly fiche: Fiche;
  /** Question en cours (index), ou le nombre de questions quand tout est répondu. */
  readonly question: number;
  /** Une relance est ouverte sur la question en cours. */
  readonly challenged: boolean;
  /** Dernière réponse donnée, affichée au-dessus de la question suivante. */
  readonly lastAnswer: string;
  readonly terrainId: string | null;
  readonly angleId: string | null;
  readonly capEdits: CapEdits;
  /** Extrait d'une promesse que l'assistant vient de refuser d'inscrire au cap. */
  readonly refusedPromise: string | null;
  readonly offer: AdOffer;
  readonly adLanguage: AdLanguage;
  /** Versions écrites par le commerçant : jamais générées, toujours « à valider par un natif ». */
  readonly drafts: Readonly<Record<DraftLanguage, string>>;
  /** Hook verrouillé : il ne change plus quand on demande une autre version. */
  readonly lockedHook: string | null;
  readonly version: number;
  /** Plans déjà filmés (index dans la liste). */
  readonly shotsDone: readonly number[];
  /** Budget du test par jour, en dollars (monnaie des montants de l'outil). */
  readonly budgetUsdPerDay: number;
  readonly results: ResultsDraft;
  /** Numéro du test en cours : 1, puis 2 après « Préparer le prochain test ». */
  readonly round: number;
}
