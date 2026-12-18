import { ANGLES, BATTLEFIELDS, battlefield, type AngleCard, type Battlefield } from "./demo.js";
import { hasSolidProof } from "./diagnostic.js";
import {
  AUDACITY_LABELS,
  MODE_LABELS,
  MODE_MAX_AUDACITY,
  type ChallengeLevel,
  type KnowledgeCards,
  type StrategistMode,
} from "./types.js";

/** Battlefield, Angle Lab et Creative Battle : l'assistant recommande et conteste, le commerçant décide. */

const text = (cards: KnowledgeCards, card: keyof KnowledgeCards): string => cards[card].text ?? "";

/** Terrain conseillé : sans preuve de résultat, on commence par un terrain qui n'en demande pas. */
export function recommendBattlefield(cards: KnowledgeCards): Battlefield {
  const problem = text(cards, "problem");
  const objection = text(cards, "objection");
  const pick = (id: string): Battlefield => battlefield(id) ?? (BATTLEFIELDS[0] as Battlefield);
  if (cards.problem.status === "confirmed" && /routine|compliqu|trop de produits/i.test(problem)) {
    return pick("simplify");
  }
  if (cards.problem.status === "confirmed" && /marques/i.test(problem) && hasSolidProof(cards)) {
    return pick("marks");
  }
  if (
    /prix|argent|cher|dure/i.test(objection) &&
    !/marche pas|confiance|d[ée][çc]u/i.test(objection)
  ) {
    return pick("value");
  }
  return pick("trust");
}

/** Pourquoi ce terrain est conseillé, en une phrase. */
export function recommendationReason(cards: KnowledgeCards): string {
  const recommended = recommendBattlefield(cards);
  if (recommended.id === "simplify")
    return "tu m'as dit que le problème à traiter est une routine trop compliquée";
  if (recommended.id === "marks")
    return "tu as une preuve à montrer, et c'est le désir le plus fort";
  if (recommended.id === "value") return "l'hésitation que tu décris porte sur le prix";
  return hasSolidProof(cards)
    ? "c'est le terrain qui te fait courir le moins de risque"
    : "tu n'as pas encore de preuve de résultat, et ce terrain n'en demande pas";
}

const OPENERS: Readonly<
  Record<ChallengeLevel, { readonly against: string; readonly agree: string }>
> = {
  soft: { against: "Une réserve, si tu permets.", agree: "C'est un choix solide." },
  direct: { against: "Je te déconseille de commencer par là.", agree: "Bon choix." },
  very_direct: {
    against: "Franchement : mauvais point de départ.",
    agree: "Bon choix. Mais ne t'endors pas.",
  },
};

/**
 * « Challenge ce choix » : l'assistant donne toujours le contre-argument, même quand il est d'accord.
 * Sans preuve, il recommande de commencer par la confiance et la transparence.
 */
export function challengeBattlefield(
  id: string,
  cards: KnowledgeCards,
  level: ChallengeLevel,
): string {
  const chosen = battlefield(id);
  if (!chosen) return "";
  const recommended = recommendBattlefield(cards);
  const opener = OPENERS[level];

  if (chosen.id === "marks" && !hasSolidProof(cards)) {
    return `${opener.against} Ce terrain demande une preuve de résultat que tu n'as pas, et le risque de claim est élevé. Commence par la confiance : montrer le produit et ce que le prix inclut ne demande aucune preuve de résultat. Tu reviendras aux marques quand tu auras des témoignages cadrés.`;
  }
  if (chosen.id === recommended.id) {
    return `${opener.agree} Voici quand même ce qui peut le faire échouer. ${chosen.weakness}`;
  }
  return `${opener.against} Ce que tu y gagnes : ${chosen.interest.charAt(0).toLowerCase()}${chosen.interest.slice(1)} Ce que tu risques : ${chosen.weakness.charAt(0).toLowerCase()}${chosen.weakness.slice(1)} Moi, je commencerais par « ${recommended.title} », parce que ${recommendationReason(cards)}. C'est toi qui décides.`;
}

// --- Angle Lab ----------------------------------------------------------------------------------

/** Les angles d'un terrain, du plus sûr au plus audacieux, limités par le mode (quatre au plus). */
export function anglesFor(
  battlefieldId: string | null,
  mode: StrategistMode,
): readonly AngleCard[] {
  return ANGLES.filter(
    (item) => item.battlefieldId === battlefieldId && item.audacity <= MODE_MAX_AUDACITY[mode],
  ).sort((a, b) => a.audacity - b.audacity);
}

/**
 * Les deux angles que l'assistant enverrait en Creative Battle : le plus sûr, face au plus audacieux
 * que le mode autorise. Le commerçant peut en choisir d'autres.
 */
export function suggestedShortlist(
  battlefieldId: string | null,
  mode: StrategistMode,
): readonly string[] {
  const available = anglesFor(battlefieldId, mode);
  const first = available[0];
  const last = available[available.length - 1];
  return first && last && first.id !== last.id ? [first.id, last.id] : [];
}

// --- Creative Battle ----------------------------------------------------------------------------

export interface BattleOpinion {
  /** L'angle que l'assistant défend. */
  readonly defends: string;
  readonly text: string;
}

/** L'assistant peut défendre un angle. Il donne sa raison ; la décision reste au commerçant. */
export function defendInBattle(
  a: AngleCard,
  b: AngleCard,
  cards: KnowledgeCards,
  mode: StrategistMode,
  level: ChallengeLevel,
): BattleOpinion {
  const solid = hasSolidProof(cards);
  const blocked = (item: AngleCard): boolean => item.proofNeed === "external" && !solid;
  const end = level === "soft" ? "Mais c'est toi qui choisis." : "C'est toi qui décides.";

  if (blocked(a) !== blocked(b)) {
    const ready = blocked(a) ? b : a;
    const waiting = blocked(a) ? a : b;
    const start =
      level === "very_direct"
        ? `« ${ready.name} », sans hésiter.`
        : `Je défends « ${ready.name} ».`;
    return {
      defends: ready.id,
      text: `${start} Tu peux la tourner tout de suite. « ${waiting.name} » demande d'abord ceci : ${waiting.proofNeeded} ${end}`,
    };
  }
  const bolder = a.audacity >= b.audacity ? a : b;
  const safer = bolder.id === a.id ? b : a;
  if (mode === "classic") {
    return {
      defends: safer.id,
      text: `Les deux sont faisables. En mode ${MODE_LABELS[mode]}, je testerais d'abord « ${safer.name} » : c'est la plus simple à produire et à défendre (niveau ${AUDACITY_LABELS[safer.audacity]}). ${end}`,
    };
  }
  return {
    defends: bolder.id,
    text: `Les deux sont faisables. En mode ${MODE_LABELS[mode]}, je testerais d'abord « ${bolder.name} » : plus audacieuse (niveau ${AUDACITY_LABELS[bolder.audacity]}), elle t'apprend plus vite ce qui arrête ton audience. ${end}`,
  };
}
