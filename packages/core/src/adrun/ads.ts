import type { AdsMarketParams, Range } from "../market/index.js";
import type { SourceRef } from "../epistemic.js";
import {
  HOOK_TONES,
  angle,
  battlefield,
  callToAction,
  hasSolidProof,
  type AngleCard,
  type HookTone,
} from "../strategist/index.js";
import { otherAngle } from "./angle.js";
import { ficheCards } from "./fiche.js";
import type { AdRun } from "./types.js";

/**
 * Étape 4, « Tes pubs » : ce qu'il faut filmer, ce qu'il faut coller dans Meta, et le plan de test.
 * Tout est en français : l'outil n'écrit ni Derja ni arabe. « Autre version » change le ton du hook
 * et de l'appel à l'action ; le cap, lui, ne bouge jamais.
 */

type AdsInput = Pick<
  AdRun,
  "fiche" | "productId" | "terrainId" | "angleId" | "capEdits" | "offer" | "lockedHook" | "version"
>;

/** Ton de la version demandée : on fait le tour des quatre tons. */
export function versionTone(version: number): HookTone {
  return HOOK_TONES[(Math.max(1, version) - 1) % HOOK_TONES.length] ?? "simple";
}

/** Le hook de la version en cours, ou le hook verrouillé. */
export function adHook(run: Pick<AdRun, "angleId" | "lockedHook" | "version">): string {
  if (run.lockedHook !== null) return run.lockedHook;
  return angle(run.angleId)?.hooks[versionTone(run.version)] ?? "";
}

/** Phrase de réassurance : le paiement à la livraison seulement s'il est confirmé, sinon la promesse du cap. */
const COD_LINE = "Paiement à la livraison : tu paies quand tu reçois ton colis.";

export const SCRIPT_PARTS = ["hook", "tension", "proof", "reassure", "action"] as const;
export type ScriptPart = (typeof SCRIPT_PARTS)[number];

export interface ScriptLine {
  readonly part: ScriptPart;
  /** « 0–2 s ». */
  readonly time: string;
  readonly text: string;
}

const TIMES: Readonly<Record<ScriptPart, string>> = {
  hook: "0–2 s",
  tension: "2–5 s",
  proof: "5–10 s",
  reassure: "10–13 s",
  action: "13–15 s",
};

/** Script de 15 secondes, en cinq lignes minutées. `null` tant que l'angle n'est pas choisi. */
export function adScript(run: AdsInput): ScriptLine[] | null {
  const terrain = battlefield(run.terrainId);
  const chosen = angle(run.angleId);
  if (!terrain || !chosen) return null;
  const text: Readonly<Record<ScriptPart, string>> = {
    hook: adHook(run),
    tension: terrain.voice,
    proof: chosen.body,
    reassure: run.offer.cod === true ? COD_LINE : (run.capEdits.promise ?? chosen.promise[0]),
    action: callToAction(versionTone(run.version)),
  };
  return SCRIPT_PARTS.map((part) => ({ part, time: TIMES[part], text: text[part] }));
}

/** Les plans à filmer au téléphone. */
export function adShots(run: Pick<AdRun, "angleId">): readonly string[] {
  return angle(run.angleId)?.film ?? [];
}

export const PASTE_KEYS = ["headline", "body", "button"] as const;
export type PasteKey = (typeof PASTE_KEYS)[number];

/** Les trois textes à coller dans le gestionnaire de publicités. */
export function adPaste(run: AdsInput): Readonly<Record<PasteKey, string>> | null {
  const chosen = angle(run.angleId);
  if (!chosen) return null;
  return {
    headline: adHook(run),
    body: run.offer.cod === true ? `${chosen.body} Paiement à la livraison.` : chosen.body,
    button: "Commander",
  };
}

/** Tout le brief en texte simple, pour le copier ou le partager. */
export function adBriefText(run: AdsInput): string {
  const script = adScript(run) ?? [];
  const paste = adPaste(run);
  return [
    ...script.map((line) => `${line.time} · ${line.text}`),
    "",
    ...adShots(run).map((shot) => `- ${shot}`),
    ...(paste ? ["", paste.headline, paste.body] : []),
  ].join("\n");
}

// --- Plan de test -------------------------------------------------------------------------------

/** Trois pubs au plus dans un test : au-delà, le budget se disperse. */
export const MAX_TEST_CREATIVES = 3;

/**
 * Tout le test tient en 30 jours au plus (décision de Seddik, 07/12/2026). Sa durée n'est pas
 * fixe : elle dépend du nombre de créas et d'angles à tester, et du budget qui les fait tourner.
 */
export const MAX_TEST_DAYS = 30;

export const TEST_ROLES = ["exploit", "iterate", "explore"] as const;
export type TestRole = (typeof TEST_ROLES)[number];

export interface TestCreative {
  readonly role: TestRole;
  readonly angle: AngleCard;
  /** Série où cette créa tourne (1, 2…) : les créas d'une même série tournent ensemble. */
  readonly series: number;
  /** Part du budget quotidien, en $ : partagé à parts égales entre les créas de sa série. */
  readonly usdPerDay: number;
  /** Preuve à réunir avant de tourner cette créa, quand le commerçant ne l'a pas. */
  readonly proofFirst: string | null;
}

export interface TestPlan {
  readonly usdPerDay: number;
  readonly creatives: readonly TestCreative[];
  /** Créas que le budget fait tourner en même temps. */
  readonly parallel: number;
  /** Séries à enchaîner pour tester toutes les créas. */
  readonly series: number;
  /** Durée d'une série (pack marché). */
  readonly daysPerSeries: Range;
  /** Durée de tout le test : une série après l'autre, sans dépasser `maxDays`. */
  readonly days: Range;
  readonly maxDays: number;
  readonly totalUsd: Range;
  /** Budget inférieur au minimum pour juger une seule créa. */
  readonly underfunded: boolean;
  /** D'où viennent ces repères : des règles de terrain, pas des mesures. */
  readonly sources: readonly SourceRef[];
}

/** Budgets proposés d'un toucher : de quoi tester trois créas, du minimum au confortable. */
export function budgetChoices(ads: AdsMarketParams): number[] {
  const { min, max } = ads.costPerCreativePerDay.value;
  const low = min * MAX_TEST_CREATIVES;
  const high = max * MAX_TEST_CREATIVES;
  const middle = Math.round((low + high) / 2 / 5) * 5;
  return [...new Set([low, middle, high])].sort((a, b) => a - b);
}

/**
 * Le plan de test : une hypothèse, tirée du pack marché. Il dit combien de créas tester et combien
 * de temps, jamais laquelle va gagner. Les trois créas (deux hooks de l'angle choisi, puis l'autre
 * angle) sont toujours testées : un petit budget les fait tourner en plusieurs séries, donc plus
 * longtemps, dans la limite de `MAX_TEST_DAYS`.
 */
export function testPlan(
  run: Pick<AdRun, "fiche" | "productId" | "terrainId" | "angleId" | "budgetUsdPerDay">,
  ads: AdsMarketParams,
): TestPlan | null {
  const main = angle(run.angleId);
  if (!main) return null;
  const cost = ads.costPerCreativePerDay.value;
  const daysPerSeries = ads.testDays.value;
  const budget = run.budgetUsdPerDay;
  const parallel = Math.min(MAX_TEST_CREATIVES, Math.max(1, Math.floor(budget / cost.min)));
  const series = Math.ceil(TEST_ROLES.length / parallel);
  const days = {
    min: Math.min(MAX_TEST_DAYS, series * daysPerSeries.min),
    max: Math.min(MAX_TEST_DAYS, series * daysPerSeries.max),
  };
  const solid = hasSolidProof(ficheCards(run));
  const explore = otherAngle(run) ?? main;
  const angles: readonly AngleCard[] = [main, main, explore];
  const seriesOf = (index: number): number => Math.floor(index / parallel) + 1;

  return {
    usdPerDay: budget,
    creatives: TEST_ROLES.map((role, index) => {
      const item = angles[index] ?? main;
      const together = TEST_ROLES.filter((_, other) => seriesOf(other) === seriesOf(index)).length;
      return {
        role,
        angle: item,
        series: seriesOf(index),
        usdPerDay: Math.round((budget / together) * 100) / 100,
        proofFirst: item.proofNeed === "external" && !solid ? item.proofNeeded : null,
      };
    }),
    parallel,
    series,
    daysPerSeries,
    days,
    maxDays: MAX_TEST_DAYS,
    totalUsd: { min: budget * days.min, max: budget * days.max },
    underfunded: budget < cost.min,
    sources: [...ads.costPerCreativePerDay.sources, ...ads.testDays.sources].filter(
      (source, index, all) => all.findIndex((other) => other.ref === source.ref) === index,
    ),
  };
}
