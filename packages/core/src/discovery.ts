import type { Marked, SourceRef } from "./epistemic.js";
import type { ExtractedField, PriceValue, ProductExtraction } from "./product-extraction.js";

/**
 * Chat de découverte et Product Understanding Brief (règles du projet, README.md).
 *  - une question prioritaire à la fois, sur ce qui est encore inconnu ;
 *  - chaque entrée du brief est « confirmée par la page », « confirmée par le client » ou « inconnue » ;
 *  - le brief est versionné : toute réponse, correction ou confirmation produit une nouvelle version ;
 *  - aucune recommandation tant que le brief n'est pas confirmé (AC-21) ; une correction après
 *    confirmation annule celle-ci ;
 *  - cinq champs clés suffisent pour générer ; « Générer » vaut confirmation du brief tel qu'il est
 *    (correctif UX du 06/12/2026), les autres champs affinent sans jamais bloquer.
 * Logique pure et déterministe : aucune IA, aucune déduction. Une réponse du client est enregistrée
 * telle quelle, comme une affirmation (`claim`) à prouver avant tout usage publicitaire.
 */

export const DISCOVERY_STATES = [
  "imported",
  "extracting",
  "needs_clarification",
  "ready_for_confirmation",
  "confirmed",
  "recommendations_allowed",
] as const;
export type DiscoveryState = (typeof DISCOVERY_STATES)[number];

/** Thèmes du brief, dans l'ordre de priorité des questions (PRD §5, « Chat interactif »). */
export const BRIEF_TOPICS = [
  "product",
  "price",
  "audience",
  "problem",
  "ingredients",
  "proof",
  "differentiation",
  "offer",
  "delivery",
  "margin",
  "stock",
  "objections",
  "budget",
  "tone",
  "taboos",
] as const;
export type BriefTopic = (typeof BRIEF_TOPICS)[number];

export type BriefOrigin = "page" | "client" | "unknown";

/**
 * Champs clés : ceux qu'il faut connaître pour un premier brief créatif crédible
 * (correctif UX de Seddik, 06/12/2026). Produit, prix et stock viennent de la page.
 */
export const KEY_TOPICS = [
  "audience",
  "problem",
  "differentiation",
  "offer",
  "taboos",
] as const satisfies readonly BriefTopic[];
export type KeyTopic = (typeof KEY_TOPICS)[number];

export const isKeyTopic = (topic: BriefTopic): topic is KeyTopic =>
  (KEY_TOPICS as readonly BriefTopic[]).includes(topic);

export interface BriefEntry {
  readonly topic: BriefTopic;
  readonly origin: BriefOrigin;
  readonly answer: Marked<string | null>;
  /** La question a déjà été posée (réponse donnée ou « je ne sais pas ») : elle n'est pas reposée. */
  readonly asked: boolean;
}

export interface ProductBrief {
  readonly productUrl: string;
  /** Incrémentée à chaque modification ; la version 1 est celle issue de la page. */
  readonly version: number;
  readonly state: DiscoveryState;
  readonly entries: readonly BriefEntry[];
  readonly updatedAt: string;
  readonly confirmedAt: string | null;
  readonly confirmedVersion: number | null;
}

export interface DiscoveryQuestion {
  readonly topic: BriefTopic;
  readonly label: string;
  readonly question: string;
  readonly hint: string;
}

/** Libellés et questions : textes d'interface en français, jamais des expressions Derja. */
export const BRIEF_QUESTIONS: Readonly<Record<BriefTopic, Omit<DiscoveryQuestion, "topic">>> = {
  product: {
    label: "Produit",
    question: "Quel est le nom exact du produit ?",
    hint: "Le nom tel que vous le vendez.",
  },
  price: {
    label: "Prix",
    question: "Quel est le prix de vente actuel ?",
    hint: "Montant et devise, par exemple « 29 TND ».",
  },
  audience: {
    label: "Cible",
    question: "Qui achète le plus souvent ce produit ?",
    hint: "Cochez ce qui correspond, puis précisez si besoin.",
  },
  problem: {
    label: "Problème",
    question: "Quel problème règle-t-il pour cette personne ?",
    hint: "Avec les mots de vos clients, pas ceux de la fiche technique.",
  },
  ingredients: {
    label: "Composition",
    question:
      "Quels sont les ingrédients, composants ou caractéristiques clés (avec dosages si utile) ?",
    hint: "Seulement ce qui est réellement dans le produit.",
  },
  proof: {
    label: "Preuves",
    question: "Quelles preuves pouvez-vous montrer ?",
    hint: "Avis vérifiables, tests, certificats, photos avant/après autorisées. Sinon, passez.",
  },
  differentiation: {
    label: "Différence",
    question: "Pourquoi vous plutôt qu'un autre ?",
    hint: "Une différence concrète et vérifiable.",
  },
  offer: {
    label: "Offre",
    question: "Quelle est l'offre en ce moment ?",
    hint: "Promotion, pack, livraison offerte, cadeau, date de fin.",
  },
  delivery: {
    label: "Livraison",
    question: "Comment se passent la livraison et le paiement ?",
    hint: "Frais, délais, zones, paiement à la livraison.",
  },
  margin: {
    label: "Marge",
    question: "Quelle marge avez-vous sur ce produit ?",
    hint: "Un ordre de grandeur suffit. Cette information reste privée.",
  },
  stock: {
    label: "Stock",
    question: "Quel stock avez-vous pour ce produit ?",
    hint: "Quantité disponible ou délai de réapprovisionnement.",
  },
  objections: {
    label: "Objections",
    question: "Quelles objections entendez-vous le plus souvent avant l'achat ?",
    hint: "Prix, confiance, efficacité, livraison…",
  },
  budget: {
    label: "Budget",
    question: "Quel budget publicitaire prévoyez-vous pour ce produit ?",
    hint: "Par jour ou par mois, même approximatif.",
  },
  tone: {
    label: "Ton",
    question: "Quel ton voulez-vous pour vos publicités ?",
    hint: "Par exemple : proche et familier, expert, humoristique.",
  },
  taboos: {
    label: "Interdits",
    question: "Qu'est-ce qu'on ne doit jamais dire ou promettre ?",
    hint: "Mots, promesses, sujets ou images à éviter.",
  },
};

/** Groupe de réponses à cocher : une question porte une seule information à la fois. */
export interface ChoiceGroup {
  readonly label: string;
  /** Plusieurs réponses possibles dans le groupe. */
  readonly multiple: boolean;
  readonly options: readonly string[];
}

const AUDIENCE_GENDERS = ["Femmes", "Hommes", "Mixte"] as const;
const AUDIENCE_AGES = ["18-25 ans", "25-35 ans", "35 ans et plus"] as const;

/**
 * Réponses à cocher proposées pour un champ. Les régions viennent du pack marché, jamais d'ici.
 * Une case cochée est enregistrée comme une réponse du client, au même titre qu'un texte saisi.
 */
export function briefChoices(
  topic: BriefTopic,
  market: { readonly audienceRegions: readonly string[] },
): readonly ChoiceGroup[] {
  switch (topic) {
    case "audience":
      return [
        { label: "Qui", multiple: false, options: AUDIENCE_GENDERS },
        { label: "Âge", multiple: true, options: AUDIENCE_AGES },
        { label: "Région", multiple: true, options: [...market.audienceRegions, "Autre"] },
      ];
    case "offer":
      return [{ label: "Offre", multiple: false, options: ["Pas d'offre en ce moment"] }];
    case "taboos":
      return [
        {
          label: "Interdits",
          multiple: false,
          options: ["Pas de promesse de résultat garanti", "Aucun interdit particulier"],
        },
      ];
    default:
      return [];
  }
}

/** Assemble les cases cochées et la précision saisie en une seule réponse lisible. */
export function composeAnswer(selected: readonly (readonly string[])[], detail: string): string {
  return [...selected.map((group) => group.join(", ")), detail.trim()]
    .filter((part) => part !== "")
    .join(" · ");
}

export const MAX_ANSWER_LENGTH = 2000;

/** Convention fixe (pas une mesure) : le client connaît son produit, mais sa réponse n'est pas vérifiée. */
export const CLIENT_ANSWER_CONFIDENCE = 0.8;
export const CLIENT_SOURCE_REF = "client";

export type DiscoveryError =
  | "empty_answer"
  | "answer_too_long"
  | "unknown_topic"
  | "not_ready_for_confirmation"
  | "not_confirmed"
  | "key_fields_missing";

export type DiscoveryResult =
  | { readonly ok: true; readonly brief: ProductBrief }
  | { readonly ok: false; readonly error: DiscoveryError };

const AVAILABILITY_TEXT: Readonly<Record<string, string>> = {
  InStock: "En stock",
  OutOfStock: "Rupture de stock",
  PreOrder: "Précommande",
  SoldOut: "Épuisé",
};

function priceText(price: PriceValue): string {
  return price.currency === null ? price.raw : `${price.raw} ${price.currency}`;
}

function unknownEntry(topic: BriefTopic, now: string): BriefEntry {
  return {
    topic,
    origin: "unknown",
    asked: false,
    answer: { value: null, status: "unknown", sources: [], confidence: 0, producedAt: now },
  };
}

/** Entrée « confirmée par la page » : reprend le statut, les sources et la confiance du champ extrait. */
function pageEntry<T>(
  topic: BriefTopic,
  field: ExtractedField<T>,
  text: string | null,
  now: string,
): BriefEntry {
  if (text === null || field.status === "unknown") return unknownEntry(topic, now);
  return {
    topic,
    origin: "page",
    asked: false,
    answer: {
      value: text,
      status: field.status,
      sources: field.sources,
      confidence: field.confidence,
      producedAt: field.producedAt,
    },
  };
}

function offerEntry(extraction: ProductExtraction, now: string): BriefEntry {
  const { compareAtPrice, variants } = extraction;
  const parts: string[] = [];
  const sources: SourceRef[] = [];
  let confidence = 1;
  if (compareAtPrice.value !== null) {
    parts.push(`Prix barré affiché : ${priceText(compareAtPrice.value)}`);
    sources.push(...compareAtPrice.sources);
    confidence = Math.min(confidence, compareAtPrice.confidence);
  }
  if (variants.value.length > 0) {
    const list = variants.value
      .map((variant, index) => {
        const name = variant.name ?? variant.sku ?? `Variante ${index + 1}`;
        return variant.price === null ? name : `${name} — ${priceText(variant.price)}`;
      })
      .join(" ; ");
    parts.push(`Formats : ${list}`);
    sources.push(...variants.sources);
    confidence = Math.min(confidence, variants.confidence);
  }
  if (parts.length === 0) return unknownEntry("offer", now);
  const unique = sources.filter(
    (source, index) => sources.findIndex((other) => other.ref === source.ref) === index,
  );
  return {
    topic: "offer",
    origin: "page",
    asked: false,
    answer: {
      value: parts.join(". "),
      // Un prix barré est une affirmation de la marque, pas un fait vérifié.
      status: compareAtPrice.value !== null ? "claim" : variants.status,
      sources: unique,
      confidence,
      producedAt: extraction.observedAt,
    },
  };
}

function stateOf(entries: readonly BriefEntry[]): DiscoveryState {
  return entries.some((entry) => entry.origin === "unknown" && !entry.asked)
    ? "needs_clarification"
    : "ready_for_confirmation";
}

/** Construit la version 1 du brief à partir de ce que la page affiche. Rien n'est déduit. */
export function startDiscovery(extraction: ProductExtraction, now: string): ProductBrief {
  const { name, price, delivery, availability } = extraction;
  const fromPage: Partial<Record<BriefTopic, BriefEntry>> = {
    product: pageEntry("product", name, name.value, now),
    price: pageEntry("price", price, price.value === null ? null : priceText(price.value), now),
    offer: offerEntry(extraction, now),
    delivery: pageEntry("delivery", delivery, delivery.value, now),
    stock: pageEntry(
      "stock",
      availability,
      availability.value === null
        ? null
        : (AVAILABILITY_TEXT[availability.value] ?? availability.value),
      now,
    ),
  };
  const entries = BRIEF_TOPICS.map((topic) => fromPage[topic] ?? unknownEntry(topic, now));
  return {
    productUrl: extraction.url,
    version: 1,
    state: stateOf(entries),
    entries,
    updatedAt: now,
    confirmedAt: null,
    confirmedVersion: null,
  };
}

/** La question prioritaire : le premier thème inconnu qui n'a pas encore été posé. */
export function nextQuestion(brief: ProductBrief): DiscoveryQuestion | null {
  const entry = brief.entries.find(
    (candidate) => candidate.origin === "unknown" && !candidate.asked,
  );
  return entry ? { topic: entry.topic, ...BRIEF_QUESTIONS[entry.topic] } : null;
}

/** Nombre de questions restant à poser. */
export function remainingQuestions(brief: ProductBrief): number {
  return brief.entries.filter((entry) => entry.origin === "unknown" && !entry.asked).length;
}

/** Nouvelle version du brief ; toute modification annule une confirmation antérieure. */
function revise(brief: ProductBrief, entries: readonly BriefEntry[], now: string): ProductBrief {
  return {
    productUrl: brief.productUrl,
    version: brief.version + 1,
    state: stateOf(entries),
    entries,
    updatedAt: now,
    confirmedAt: null,
    confirmedVersion: null,
  };
}

const isTopic = (topic: string): topic is BriefTopic =>
  (BRIEF_TOPICS as readonly string[]).includes(topic);

/**
 * Enregistre une réponse ou une correction du client sur un thème (y compris une valeur lue sur la page).
 * La réponse est stockée telle quelle, marquée `claim` et « confirmée par le client ».
 */
export function answerQuestion(
  brief: ProductBrief,
  topic: string,
  answer: string,
  now: string,
): DiscoveryResult {
  if (!isTopic(topic)) return { ok: false, error: "unknown_topic" };
  const text = answer.trim();
  if (text === "") return { ok: false, error: "empty_answer" };
  if (text.length > MAX_ANSWER_LENGTH) return { ok: false, error: "answer_too_long" };

  const entries = brief.entries.map((entry) =>
    entry.topic !== topic
      ? entry
      : ({
          topic,
          origin: "client",
          asked: true,
          answer: {
            value: text,
            status: "claim",
            sources: [{ ref: CLIENT_SOURCE_REF, observedAt: now }],
            confidence: CLIENT_ANSWER_CONFIDENCE,
            producedAt: now,
          },
        } satisfies BriefEntry),
  );
  return { ok: true, brief: revise(brief, entries, now) };
}

/** « Je ne sais pas » : le thème reste inconnu, mais la question n'est plus posée. */
export function skipQuestion(brief: ProductBrief, topic: string, now: string): DiscoveryResult {
  if (!isTopic(topic)) return { ok: false, error: "unknown_topic" };
  const entries = brief.entries.map((entry) =>
    entry.topic === topic && entry.origin === "unknown" ? { ...entry, asked: true } : entry,
  );
  return { ok: true, brief: revise(brief, entries, now) };
}

/** Termine les questions : tout ce qui reste inconnu le reste, sans être reposé. */
export function skipRemainingQuestions(brief: ProductBrief, now: string): ProductBrief {
  if (remainingQuestions(brief) === 0) return brief;
  const entries = brief.entries.map((entry) =>
    entry.origin === "unknown" ? { ...entry, asked: true } : entry,
  );
  return revise(brief, entries, now);
}

/** Le client confirme le brief tel qu'il est : possible seulement quand plus aucune question n'est en attente. */
export function confirmBrief(brief: ProductBrief, now: string): DiscoveryResult {
  if (brief.state !== "ready_for_confirmation") {
    return { ok: false, error: "not_ready_for_confirmation" };
  }
  return {
    ok: true,
    brief: {
      ...brief,
      version: brief.version + 1,
      state: "confirmed",
      updatedAt: now,
      confirmedAt: now,
      confirmedVersion: brief.version + 1,
    },
  };
}

/**
 * Débloque les recommandations pour un brief confirmé.
 * Point d'accroche prévu pour le contrôle de conformité (claims cosmétiques/santé) avant tout brief créatif.
 */
export function allowRecommendations(brief: ProductBrief): DiscoveryResult {
  if (brief.state !== "confirmed") return { ok: false, error: "not_confirmed" };
  return { ok: true, brief: { ...brief, state: "recommendations_allowed" } };
}

/** Garde à appeler avant toute recommandation (AC-21). */
export function canRecommend(brief: ProductBrief): boolean {
  return brief.state === "recommendations_allowed" && brief.confirmedVersion === brief.version;
}

/** Avancement des champs clés : « 3/5 », et ceux qui manquent encore. */
export function keyFieldProgress(brief: ProductBrief): {
  readonly done: number;
  readonly total: number;
  readonly missing: readonly KeyTopic[];
} {
  const missing = KEY_TOPICS.filter((topic) =>
    brief.entries.some((entry) => entry.topic === topic && entry.origin === "unknown"),
  );
  return { done: KEY_TOPICS.length - missing.length, total: KEY_TOPICS.length, missing };
}

/** Les cinq champs clés sont renseignés : la génération peut être demandée. */
export function readyToGenerate(brief: ProductBrief): boolean {
  return keyFieldProgress(brief).missing.length === 0;
}

/** Le client peut demander la génération : brief déjà confirmé, ou champs clés tous renseignés. */
export function canGenerate(brief: ProductBrief): boolean {
  return canRecommend(brief) || readyToGenerate(brief);
}

/**
 * « Générer » vaut confirmation : le client confirme le brief tel qu'il est en demandant la génération.
 * Une seule nouvelle version, enregistrée sans étape à part. Les champs secondaires encore inconnus
 * le restent (et ne seront plus demandés) ; ils ne bloquent jamais.
 * Un brief déjà confirmé et inchangé est rendu tel quel, sans nouvelle version.
 */
export function confirmForGeneration(brief: ProductBrief, now: string): DiscoveryResult {
  if (canRecommend(brief)) return { ok: true, brief };
  if (!readyToGenerate(brief)) return { ok: false, error: "key_fields_missing" };
  const version = brief.version + 1;
  return {
    ok: true,
    brief: {
      productUrl: brief.productUrl,
      version,
      state: "recommendations_allowed",
      entries: brief.entries.map((entry) =>
        entry.origin === "unknown" ? { ...entry, asked: true } : entry,
      ),
      updatedAt: now,
      confirmedAt: now,
      confirmedVersion: version,
    },
  };
}
