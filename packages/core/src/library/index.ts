import type { BriefTopic, ProductBrief } from "../discovery.js";
import { BRIEF_QUESTIONS } from "../discovery.js";
import { FRAMEWORKS } from "./frameworks.js";
import { LEVERS } from "./levers.js";
import { AWARENESS_LEVELS, TONES } from "./tones.js";
import {
  CONFIRMED_FACT_LABELS,
  type ConfirmedFact,
  type LibraryEntry,
  type Requirement,
} from "./types.js";

export * from "./types.js";
export { EXAMPLE_NOTICE } from "./example.js";
export { FRAMEWORKS } from "./frameworks.js";
export { LEVERS } from "./levers.js";
export { AWARENESS_LEVELS, TONES } from "./tones.js";

/** Toute la bibliothèque, brouillons compris : pour la relecture seulement. */
export const CREATIVE_LIBRARY: readonly LibraryEntry[] = [
  ...FRAMEWORKS,
  ...LEVERS,
  ...TONES,
  ...AWARENESS_LEVELS,
];

/** Entrées utilisables par la génération, le chat de découverte et le MCP : validées uniquement. */
export function servableEntries(
  entries: readonly LibraryEntry[] = CREATIVE_LIBRARY,
): LibraryEntry[] {
  return entries.filter((entry) => entry.review.status === "validated");
}

export interface Availability {
  readonly id: string;
  readonly available: boolean;
  /** Raisons, en français, pour lesquelles l'entrée n'est pas utilisable sur ce brief. */
  readonly missing: readonly string[];
}

/** Exigence en clair, pour l'écran de relecture. */
export function requirementLabel(requirement: Requirement): string {
  if (requirement.kind === "topic_known") {
    const labels = requirement.topics.map((topic) => BRIEF_QUESTIONS[topic].label.toLowerCase());
    return `Thème connu : ${labels.join(" ou ")}`;
  }
  return `Confirmé par la marque : ${CONFIRMED_FACT_LABELS[requirement.fact]}`;
}

function topicKnown(brief: ProductBrief, topic: BriefTopic): boolean {
  const entry = brief.entries.find((candidate) => candidate.topic === topic);
  return entry !== undefined && entry.origin !== "unknown" && entry.answer.value !== null;
}

function unmet(
  requirement: Requirement,
  brief: ProductBrief,
  confirmed: ReadonlySet<ConfirmedFact>,
): string | null {
  if (requirement.kind === "topic_known") {
    if (requirement.topics.some((topic) => topicKnown(brief, topic))) return null;
    const labels = requirement.topics.map((topic) => BRIEF_QUESTIONS[topic].label.toLowerCase());
    return `Il faut connaître : ${labels.join(" ou ")}.`;
  }
  return confirmed.has(requirement.fact)
    ? null
    : `Il faut ${CONFIRMED_FACT_LABELS[requirement.fact]}, confirmé(e) explicitement par la marque.`;
}

/**
 * Ce qu'une entrée exige est-il réuni dans ce brief ? Sert à ne proposer que des méthodes appuyées
 * et à expliquer (contester) un choix qui ne l'est pas, par exemple un FOMO sans date de fin réelle.
 */
export function availability(
  entry: LibraryEntry,
  brief: ProductBrief,
  confirmed: ReadonlySet<ConfirmedFact> = new Set(),
): Availability {
  const missing = entry.requires
    .map((requirement) => unmet(requirement, brief, confirmed))
    .filter((reason): reason is string => reason !== null);
  return { id: entry.id, available: missing.length === 0, missing };
}
