import type { SourceRef } from "../epistemic.js";
import { formatUsd } from "../market/budget.js";
import type { AdsMarketParams, Range } from "../market/types.js";
import { anglesFor, recommendBattlefield } from "./angles.js";
import {
  OBJECTIVE_EVENT,
  callToAction,
  deriveNorthStar,
  mainSpec,
  scriptBeats,
  screenTexts,
  voiceOver,
  type CreativeSpec,
} from "./creative.js";
import {
  ANGLES,
  angle as findAngle,
  battlefield as findBattlefield,
  type AngleCard,
} from "./demo.js";
import {
  LANGUAGE_LABELS,
  OBJECTIVE_LABELS,
  HOOK_TONES,
  TONE_LABELS,
  type CreativeRun,
  type HookTone,
} from "./types.js";

/**
 * Budget & Portfolio, puis Launch Brief.
 * Le budget est en dollars, comme les paramètres du pack marché. Les seuils et les répartitions sont
 * des hypothèses (règle terrain et PRD v2) : ils disent combien de créas tester, jamais laquelle gagnera.
 */

export type PortfolioRole = "exploit" | "iterate" | "explore" | "wild";

export const ROLE_LABELS: Readonly<Record<PortfolioRole, string>> = {
  exploit: "Exploiter",
  iterate: "Itérer",
  explore: "Explorer",
  wild: "Go Wild",
};

/** Chaque rôle expliqué en clair. */
export const ROLE_NOTES: Readonly<Record<PortfolioRole, string>> = {
  exploit: "Ta meilleure carte : l'angle que tu as choisi.",
  iterate: "Le même angle, avec une variation : on apprend ce qui le porte.",
  explore: "Un autre angle, pour ne pas tout miser sur une seule idée.",
  wild: "Un pari audacieux, avec une petite part du budget.",
};

export type BudgetTier = "unknown" | "none" | "small" | "medium" | "large";

export const TIER_LABELS: Readonly<Record<BudgetTier, string>> = {
  unknown: "Budget à décider",
  none: "Budget insuffisant pour un test",
  small: "Petit budget",
  medium: "Budget intermédiaire",
  large: "Budget élevé",
};

export interface BudgetSplit {
  readonly exploit: number;
  readonly iterate: number;
  readonly explore: number;
}

const SPLITS: Readonly<Record<"small" | "medium" | "large", BudgetSplit>> = {
  small: { exploit: 60, iterate: 25, explore: 15 },
  medium: { exploit: 50, iterate: 30, explore: 20 },
  // Le PRD v2 ne donne pas de répartition pour un budget élevé : on reprend l'intermédiaire, en le disant.
  large: { exploit: 50, iterate: 30, explore: 20 },
};

export interface PortfolioRow {
  readonly id: string;
  readonly priority: number;
  readonly role: PortfolioRole;
  readonly angleId: string;
  readonly angleName: string;
  readonly tone: HookTone;
  readonly hook: string;
  readonly format: string;
  readonly hypothesis: string;
  /** Part du budget, en dollars. `null` si le budget n'est pas décidé ou ne permet pas de tester. */
  readonly costUsd: number | null;
  readonly signal: string;
  readonly decision: string;
}

export interface PortfolioPlan {
  readonly tier: BudgetTier;
  readonly budgetUsd: number | null;
  readonly split: BudgetSplit | null;
  /** Coût d'un test pour une créa : du minimum pour la lire au budget confortable. */
  readonly perCreativeUsd: Range;
  readonly rows: readonly PortfolioRow[];
  /** Explications en clair, phrase par phrase. */
  readonly notes: readonly string[];
  /** Toujours une hypothèse : règles terrain, pas des performances mesurées. */
  readonly status: "hypothesis";
  readonly sources: readonly SourceRef[];
}

const VIDEO = "Vidéo verticale 9:16";
const IMAGE = "Image fixe 4:5";

const SIGNALS: Readonly<
  Record<PortfolioRole, { readonly signal: string; readonly decision: string }>
> = {
  exploit: {
    signal: "Intention : des clics et des ajouts au panier.",
    decision:
      "Des ajouts au panier : on garde l'angle et on le décline. Rien après le test : on change le hook avant de changer d'angle.",
  },
  iterate: {
    signal:
      "Attention : part des personnes qui regardent plus de 3 secondes, comparée à la créa 1.",
    decision:
      "Mieux que la créa 1 : c'est le hook qui porte, on garde celui-ci. Moins bien : on revient au premier.",
  },
  explore: {
    signal: "Intérêt : taux de clic, comparé à l'angle principal.",
    decision:
      "Plus de clics que l'angle principal : il passe en tête au prochain test. Sinon, on l'arrête sans regret.",
  },
  wild: {
    signal: "Attention : le contre-pied arrête-t-il le scroll ?",
    decision:
      "Il arrête et fait cliquer : on en fait un vrai angle. Il arrête sans faire cliquer : on garde l'idée, on change la suite.",
  },
};

interface Candidate {
  readonly role: PortfolioRole;
  readonly angle: AngleCard;
  readonly tone: HookTone;
  readonly format: string;
  readonly hypothesis: string;
}

const toneAfter = (tone: HookTone, steps: number): HookTone =>
  HOOK_TONES[(HOOK_TONES.indexOf(tone) + steps) % HOOK_TONES.length] ?? tone;

function candidates(run: CreativeRun, main: AngleCard, tone: HookTone): readonly Candidate[] {
  const sameField = ANGLES.filter(
    (item) => item.battlefieldId === main.battlefieldId && item.id !== main.id,
  );
  const rival =
    findAngle(run.shortlist.find((id) => id !== main.id) ?? null) ??
    sameField.find((item) => item.audacity < 4) ??
    null;
  const third = sameField.find((item) => item.id !== rival?.id && item.audacity < 4) ?? null;
  const wild = sameField.find((item) => item.audacity === 4 && item.id !== rival?.id) ?? null;
  const recommended = recommendBattlefield(run.cards);
  const otherFieldId =
    recommended.id !== main.battlefieldId
      ? recommended.id
      : main.battlefieldId === "trust"
        ? "value"
        : "trust";
  const otherField = anglesFor(otherFieldId, "classic")[0] ?? null;

  const explore = (item: AngleCard): Candidate => ({
    // Un angle de niveau Go Wild reste un pari, même quand il vient de la Creative Battle.
    role: item.audacity === 4 ? "wild" : "explore",
    angle: item,
    tone,
    format: VIDEO,
    hypothesis: item.why,
  });
  const wildCard: Candidate | null = wild
    ? { role: "wild", angle: wild, tone, format: VIDEO, hypothesis: wild.why }
    : null;

  const list: (Candidate | null)[] = [
    { role: "exploit", angle: main, tone, format: VIDEO, hypothesis: main.why },
    {
      role: "iterate",
      angle: main,
      tone: toneAfter(tone, 1),
      format: VIDEO,
      hypothesis: "Même angle, autre hook : on apprend si c'est le hook ou l'angle qui porte.",
    },
    // En mode Go Wild, le pari audacieux passe avant les autres explorations.
    run.mode === "wild" ? wildCard : null,
    rival ? explore(rival) : null,
    {
      role: "iterate",
      angle: main,
      tone,
      format: IMAGE,
      hypothesis: "Même angle, en image fixe : on apprend si le format vidéo est nécessaire.",
    },
    third ? explore(third) : null,
    otherField
      ? {
          ...explore(otherField),
          hypothesis: `Un autre terrain (${findBattlefield(otherField.battlefieldId)?.short ?? "autre"}) : ${otherField.why.charAt(0).toLowerCase()}${otherField.why.slice(1)}`,
        }
      : null,
    run.mode === "wild" ? null : wildCard,
    {
      role: "iterate",
      angle: main,
      tone: toneAfter(tone, 2),
      format: VIDEO,
      hypothesis: "Même angle, troisième hook : on élargit la comparaison.",
    },
  ];
  return list.filter((item): item is Candidate => item !== null);
}

const MAX_CREATIVES = 8;

/** Répartit le budget entre les rôles présents, en dollars entiers. */
function allocate(budget: number, split: BudgetSplit, roles: readonly PortfolioRole[]): number[] {
  const bucket = (role: PortfolioRole): keyof BudgetSplit => (role === "wild" ? "explore" : role);
  const present = [...new Set(roles.map(bucket))];
  const total = present.reduce((sum, key) => sum + split[key], 0);
  const amounts = roles.map((role) => {
    const key = bucket(role);
    const count = roles.filter((other) => bucket(other) === key).length;
    return Math.floor((budget * split[key]) / total / count);
  });
  // Les arrondis reviennent à la créa principale : le total reste exactement le budget.
  const rest = budget - amounts.reduce((sum, amount) => sum + amount, 0);
  if (amounts[0] !== undefined) amounts[0] += rest;
  return amounts;
}

/**
 * Le portfolio de créas à tester, déduit du budget de la Mission et des règles terrain du marché.
 * Sans budget, on dit honnêtement ce qu'un test coûterait ; on ne désigne jamais de gagnant.
 */
export function planPortfolio(run: CreativeRun, ads: AdsMarketParams): PortfolioPlan | null {
  const main = findAngle(run.angleId);
  if (!main || !run.concept) return null;
  const cost = ads.costPerCreativePerDay.value;
  const days = ads.testDays.value;
  const perCreativeUsd = { min: cost.min * days.min, max: cost.max * days.max };
  const comfortable = cost.max * days.min;
  const all = candidates(run, main, run.concept.tone);
  const base = {
    perCreativeUsd,
    status: "hypothesis" as const,
    sources: [...ads.costPerCreativePerDay.sources, ...ads.testDays.sources].filter(
      (source, index, list) => list.findIndex((other) => other.ref === source.ref) === index,
    ),
  };
  const row = (item: Candidate, index: number, costUsd: number | null): PortfolioRow => ({
    id: `c${index + 1}`,
    priority: index + 1,
    role: item.role,
    angleId: item.angle.id,
    angleName: item.angle.name,
    tone: item.tone,
    // La créa principale porte le hook du concept, même réécrit par le commerçant.
    hook: index === 0 && run.concept ? run.concept.hook : item.angle.hooks[item.tone],
    format: item.format,
    hypothesis: item.hypothesis,
    costUsd,
    ...SIGNALS[item.role],
  });
  const testCost = `Pour lire une créa, compte entre ${formatUsd(perCreativeUsd.min)} et ${formatUsd(perCreativeUsd.max)} (${formatUsd(cost.min)} à ${formatUsd(cost.max)} par jour, pendant ${days.min} à ${days.max} jours).`;
  const disclaimer =
    "Ces chiffres viennent d'une règle terrain, pas de mesures : ce sont des hypothèses, pas une promesse de résultat.";

  const budget = run.mission?.budget ?? { kind: "unknown" as const };
  if (budget.kind === "unknown") {
    return {
      ...base,
      tier: "unknown",
      budgetUsd: null,
      split: null,
      rows: all.slice(0, 3).map((item, index) => row(item, index, null)),
      notes: [
        "Tu n'as pas encore fixé de budget : voici les trois créas par lesquelles commencer, sans montant.",
        testCost,
        disclaimer,
      ],
    };
  }
  if (budget.usd < perCreativeUsd.min) {
    return {
      ...base,
      tier: "none",
      budgetUsd: budget.usd,
      split: null,
      rows: all.slice(0, 1).map((item, index) => row(item, index, null)),
      notes: [
        `Avec ${formatUsd(budget.usd)}, aucune créa ne reçoit assez d'affichages pour être lue : il faut au moins ${formatUsd(perCreativeUsd.min)} par créa.`,
        "Tu peux tourner la créa 1 dès maintenant et la lancer quand le budget sera là.",
        disclaimer,
      ],
    };
  }

  const count = Math.min(
    MAX_CREATIVES,
    Math.max(1, Math.floor(budget.usd / comfortable)),
    all.length,
  );
  const tier: BudgetTier = count <= 3 ? "small" : count <= 6 ? "medium" : "large";
  const split = SPLITS[tier];
  const picked = all.slice(0, count);
  const amounts = allocate(
    budget.usd,
    split,
    picked.map((item) => item.role),
  );
  const fields = new Set(picked.map((item) => item.angle.battlefieldId)).size;
  const angles = new Set(picked.map((item) => item.angle.id)).size;
  const notes = [
    `Avec ${formatUsd(budget.usd)}, tu peux tester ${count} créa${count > 1 ? "s" : ""} : ${fields} terrain${fields > 1 ? "s" : ""}, ${angles} angle${angles > 1 ? "s" : ""}.`,
    `Répartition conseillée : ${split.exploit} % pour exploiter, ${split.iterate} % pour itérer, ${split.explore} % pour explorer.`,
  ];
  if (tier === "large") {
    notes.push(
      "Pour un budget élevé, la répartition n'est pas encore définie : j'applique celle du budget intermédiaire. À décider ensemble.",
    );
  }
  if (budget.usd < comfortable) {
    notes.push(
      `C'est en dessous du budget confortable pour une créa (${formatUsd(comfortable)}) : la lecture sera lente et fragile.`,
    );
  }
  notes.push(testCost, disclaimer);
  return {
    ...base,
    tier,
    budgetUsd: budget.usd,
    split,
    rows: picked.map((item, index) => row(item, index, amounts[index] ?? null)),
    notes,
  };
}

// --- Launch Brief -------------------------------------------------------------------------------

export interface LaunchBrief {
  readonly id: string;
  readonly title: string;
  readonly fields: readonly { readonly label: string; readonly text: string }[];
}

function specFor(run: CreativeRun, row: PortfolioRow, main: CreativeSpec): CreativeSpec | null {
  if (row.priority === 1) return main;
  const angle = findAngle(row.angleId);
  const battlefield = findBattlefield(angle?.battlefieldId ?? null);
  const northStar = deriveNorthStar({
    ...run,
    angleId: row.angleId,
    battlefieldId: angle?.battlefieldId ?? null,
    northStarEdits: {},
  });
  if (!angle || !battlefield || !northStar) return null;
  return {
    ...main,
    angle,
    battlefield,
    northStar,
    hook: row.hook,
    tone: row.tone,
    promiseLine: angle.promise[0],
  };
}

/** Une fiche par créa du portfolio : tout ce qu'il faut pour tourner, lancer et mesurer. */
export function buildLaunchBriefs(run: CreativeRun, ads: AdsMarketParams): readonly LaunchBrief[] {
  const plan = planPortfolio(run, ads);
  const main = mainSpec(run);
  if (!plan || !main) return [];
  return plan.rows.flatMap((row) => {
    const spec = specFor(run, row, main);
    if (!spec) return [];
    const image = row.format === IMAGE;
    const beats = scriptBeats(spec);
    const toValidate = [
      `Ingrédients cités sur la page (${spec.product.citedIngredients.join(", ")}) : à confirmer sur l'étiquette avant de les citer.`,
      ...(spec.language === "fr"
        ? []
        : [
            `Version en ${LANGUAGE_LABELS[spec.language].toLowerCase()} : à écrire et à faire relire par un natif.`,
          ]),
    ];
    const fields = [
      { label: "Objectif", text: OBJECTIVE_LABELS[spec.objective] },
      { label: "Rôle dans le test", text: `${ROLE_LABELS[row.role]}. ${ROLE_NOTES[row.role]}` },
      { label: "Angle", text: spec.angle.name },
      { label: "Concept", text: spec.angle.strategy },
      { label: "Hook", text: spec.hook },
      {
        label: "Script",
        text: image
          ? `Image fixe : ${spec.angle.film[0]}.`
          : beats.map((beat) => `${beat.time} · ${beat.part} : ${beat.voice}`).join("\n"),
      },
      {
        label: "Shot list",
        text: image
          ? `1. ${spec.angle.film[0]}`
          : spec.angle.film.map((shot, index) => `${index + 1}. ${shot}`).join("\n"),
      },
      { label: "Texte à l'écran", text: screenTexts(spec).join("\n") },
      { label: "Voix off", text: image ? "Aucune (image fixe)." : voiceOver(spec) },
      { label: "Appel à l'action", text: callToAction(spec.tone) },
      { label: "Format", text: row.format },
      { label: "Durée", text: image ? "Sans durée (image fixe)." : `${spec.duration} secondes` },
      { label: "Langue", text: LANGUAGE_LABELS[spec.language] },
      { label: "Ton", text: TONE_LABELS[spec.tone] },
      { label: "Preuves nécessaires", text: spec.angle.proofNeeded },
      { label: "Claims interdits", text: spec.northStar.avoid },
      { label: "À valider avant diffusion", text: toValidate.join("\n") },
      {
        label: "Budget recommandé",
        text:
          row.costUsd === null
            ? "À fixer. Voir Budget & Portfolio."
            : `${formatUsd(row.costUsd)} sur la durée du test (hypothèse, règle terrain).`,
      },
      { label: "Événement à mesurer", text: OBJECTIVE_EVENT[spec.objective] },
      { label: "Signal attendu", text: row.signal },
      { label: "Décision selon le résultat", text: row.decision },
    ];
    return [{ id: row.id, title: `Créa ${row.priority} · ${spec.angle.name}`, fields }];
  });
}

/** La fiche en texte simple, à copier, télécharger ou envoyer. */
export function launchBriefText(run: CreativeRun, brief: LaunchBrief): string {
  return [
    `# Launch Brief · ${brief.title}`,
    `Creative Run : ${run.name}`,
    "",
    ...brief.fields.flatMap((field) => [`## ${field.label}`, field.text, ""]),
  ]
    .join("\n")
    .trimEnd();
}
