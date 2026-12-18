import { findComplianceIssues } from "../creative/compliance.js";
import {
  BATTLEFIELDS,
  angle,
  battlefield,
  defendInBattle,
  demoProduct,
  hasSolidProof,
  priceText,
  recommendBattlefield,
  suggestedShortlist,
  type AngleCard,
  type Battlefield,
} from "../strategist/index.js";
import { adQuestions, ficheCards } from "./fiche.js";
import { CAP_KEYS, type AdRun, type CapKey } from "./types.js";

/**
 * Étape 3, « Ton angle » : le terrain (trois cartes au plus, une conseillée), deux angles face à
 * face, puis le cap en cinq lignes. L'assistant recommande et donne son avis ; le commerçant décide.
 */

/** Réglages par défaut du strategist (un menu permettra de les changer plus tard). */
const MODE = "classic";
const CHALLENGE = "direct";

// --- Écran A : le terrain -----------------------------------------------------------------------

export const TERRAIN_LIMIT = 3;

export interface TerrainOption {
  readonly battlefield: Battlefield;
  readonly recommended: boolean;
}

/** Le terrain conseillé d'abord, puis les autres : trois cartes au plus. */
export function terrainOptions(run: Pick<AdRun, "fiche" | "productId">): TerrainOption[] {
  const recommended = recommendBattlefield(ficheCards(run));
  return [recommended, ...BATTLEFIELDS.filter((item) => item.id !== recommended.id)]
    .slice(0, TERRAIN_LIMIT)
    .map((item) => ({ battlefield: item, recommended: item.id === recommended.id }));
}

// --- Écran B : deux angles face à face ----------------------------------------------------------

export interface DuelSide {
  readonly angle: AngleCard;
  /** Le hook proposé, en grand. */
  readonly hook: string;
  /** `false` : il faut d'abord réunir une preuve que le commerçant n'a pas. */
  readonly ready: boolean;
}

type DuelInput = Pick<AdRun, "fiche" | "productId" | "terrainId">;

export function duelSides(run: DuelInput): DuelSide[] {
  const solid = hasSolidProof(ficheCards(run));
  return suggestedShortlist(run.terrainId, MODE)
    .map((id) => angle(id))
    .filter((item): item is AngleCard => item !== null)
    .map((item) => ({
      angle: item,
      hook: item.hooks.simple,
      ready: item.proofNeed === "none" || solid,
    }));
}

/** « Mon avis » sur le duel : l'angle que l'assistant défend, et pourquoi. */
export function duelOpinion(run: DuelInput): { readonly defends: string; readonly text: string } {
  const [a, b] = duelSides(run);
  if (!a || !b) return { defends: "", text: "" };
  return defendInBattle(a.angle, b.angle, ficheCards(run), MODE, CHALLENGE);
}

/** L'autre angle du duel : celui qu'on garde pour explorer. */
export function otherAngle(run: DuelInput & Pick<AdRun, "angleId">): AngleCard | null {
  return duelSides(run).find((side) => side.angle.id !== run.angleId)?.angle ?? null;
}

// --- Écran C : le cap ---------------------------------------------------------------------------

/** Interdits qu'aucune réponse ne peut lever : conformité cosmétique et santé. */
export const BASE_FORBIDDEN = "Résultat garanti, effet médical, avant/après non prouvé";

export interface CapLine {
  readonly key: CapKey;
  readonly text: string;
}

type CapInput = Pick<AdRun, "fiche" | "productId" | "terrainId" | "angleId" | "capEdits">;

/** Ce que le commerçant a ajouté aux interdits, au-delà de la base. */
function extraForbidden(run: CapInput): string | null {
  if (run.capEdits.forbidden !== null) return run.capEdits.forbidden;
  const answer = run.fiche.forbidden;
  const standard = adQuestions(demoProduct(run.productId)).find(
    (question) => question.slot === "forbidden",
  )?.options;
  return answer?.status === "confirmed" && !standard?.includes(answer.text) ? answer.text : null;
}

/** Le cap : toutes les pubs le suivent. `null` tant que le terrain et l'angle ne sont pas choisis. */
export function capLines(run: CapInput): CapLine[] | null {
  const terrain = battlefield(run.terrainId);
  const chosen = angle(run.angleId);
  if (!terrain || !chosen) return null;
  const audienceQuestion = adQuestions(demoProduct(run.productId))[0];
  const extra = extraForbidden(run);
  const text: Readonly<Record<CapKey, string>> = {
    audience: run.capEdits.audience ?? run.fiche.audience?.text ?? audienceQuestion?.fallback ?? "",
    terrain: `« ${terrain.title} »`,
    angle: chosen.name,
    promise: run.capEdits.promise ?? chosen.promise[0],
    forbidden: extra ? `${BASE_FORBIDDEN} · ${extra}` : BASE_FORBIDDEN,
  };
  return CAP_KEYS.map((key) => ({ key, text: text[key] }));
}

/**
 * Une promesse réécrite par le commerçant passe le même filtre que les textes de l'outil : ce qui
 * garantit un résultat, soigne ou demande une preuve n'entre pas au cap. Rend l'extrait fautif.
 */
export function promiseIssue(text: string): string | null {
  return findComplianceIssues([text])[0]?.match ?? null;
}

// --- L'offre ------------------------------------------------------------------------------------

/** Le prix, seul élément de l'offre lu sur la page. */
export function offerPrice(run: Pick<AdRun, "productId">): string {
  return priceText(demoProduct(run.productId));
}
