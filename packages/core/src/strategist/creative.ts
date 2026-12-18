import { findComplianceIssues } from "../creative/compliance.js";
import {
  ANGLES,
  STAGINGS,
  angle as findAngle,
  battlefield as findBattlefield,
  demoProduct,
  priceText,
  type AngleCard,
  type Battlefield,
  type DemoProduct,
} from "./demo.js";
import { hasSolidProof } from "./diagnostic.js";
import {
  AUDACITY_LABELS,
  FIXED_LOCKS,
  LANGUAGE_LABELS,
  HOOK_TONES,
  TONE_LABELS,
  type ConceptState,
  type CreativeRun,
  type Duration,
  type KnowledgeCards,
  type Language,
  type LockKey,
  type NorthStar,
  type Objective,
  type StrategistMode,
  type HookTone,
} from "./types.js";

/**
 * Creative North Star, Concept Builder et Creative Prompt Engine.
 * Toutes les sorties sont construites à partir du North Star : elles ne peuvent pas s'en écarter.
 * Une régénération ne touche jamais un élément verrouillé, et dit toujours ce qu'elle a changé.
 */

// --- Creative North Star ------------------------------------------------------------------------

const BASE_AVOID: readonly string[] = [
  "Résultat garanti",
  "Promesse de santé ou de guérison",
  "Avant/après non prouvé",
  "Reprendre une promesse de la page sans preuve",
];

function availableProofs(product: DemoProduct, cards: KnowledgeCards): string {
  const base = `Le produit, son packaging, le prix (${priceText(product)}) et le format (${product.format}) affichés sur la page.`;
  const { status, text } = cards.proof;
  if (text === null || /aucune/i.test(text) || /^le produit/i.test(text)) return base;
  return status === "risk" ? `${base} Non utilisable pour l'instant : ${text}` : `${base} ${text}`;
}

function avoidList(angle: AngleCard, cards: KnowledgeCards): readonly string[] {
  const list = [...BASE_AVOID, ...angle.avoid];
  if (cards.differentiation.status === "risk") {
    list.push("Citer un ingrédient ou « formulé par des docteurs » sans l'avoir vérifié");
  }
  const own = cards.risk;
  if (own.status === "confirmed" && own.text !== null && !/rien de particulier/i.test(own.text)) {
    const known = list.some((item) =>
      item.toLowerCase().includes(own.text?.toLowerCase().replace(/^pas (?:de |d')/, "") ?? ""),
    );
    if (!known) list.push(own.text);
  }
  return list;
}

/** Le cap de toutes les créas : déduit des choix du commerçant, puis de ses propres corrections. */
export function deriveNorthStar(run: CreativeRun): NorthStar | null {
  const field = findBattlefield(run.battlefieldId);
  const angle = findAngle(run.angleId);
  if (!field || !angle) return null;
  const product = demoProduct(run.productId);
  const { cards } = run;
  const base: NorthStar = {
    audience:
      cards.audience.text ?? "À préciser : une personne qui hésite avant d'acheter un sérum.",
    situation: cards.situation.text ?? `« ${field.title} »`,
    problem: cards.problem.text ?? "À préciser.",
    tension: field.tension,
    angle: `${angle.name}. ${angle.strategy}`,
    promise: angle.promise[0],
    proofs: availableProofs(product, cards),
    avoid: avoidList(angle, cards).join("\n"),
    audacity: `${AUDACITY_LABELS[angle.audacity]} (niveau ${angle.audacity} sur 4)`,
  };
  return { ...base, ...run.northStarEdits };
}

// --- Concept Builder ----------------------------------------------------------------------------

const DEFAULT_TONE: Readonly<Record<StrategistMode, HookTone>> = {
  classic: "simple",
  growth: "direct",
  wild: "funny",
};

export function initialConcept(angle: AngleCard, mode: StrategistMode): ConceptState {
  const tone = DEFAULT_TONE[mode];
  return {
    tone,
    hook: angle.hooks[tone],
    hookEdited: false,
    promiseTake: 0,
    staging: 0,
    duration: 15,
    language: "fr",
    arabicRequested: false,
    derjaDraft: "",
    arabicDraft: "",
    locks: {
      angle: true,
      forbidden: true,
      hook: false,
      promise: false,
      product: false,
      language: false,
      tone: false,
    },
    take: 0,
    lastChanges: [],
  };
}

/** « Plus direct », « Plus drôle », « Plus premium » : une demande explicite du commerçant. */
export function setTone(concept: ConceptState, angle: AngleCard, tone: HookTone): ConceptState {
  if (concept.locks.tone) {
    return { ...concept, lastChanges: ["Le ton est verrouillé : rien n'a changé."] };
  }
  if (tone === concept.tone) return concept;
  const changes = [`Ton : ${TONE_LABELS[concept.tone]} → ${TONE_LABELS[tone]}.`];
  if (concept.locks.hook) {
    changes.push("Hook : inchangé (verrouillé).");
    return { ...concept, tone, lastChanges: changes };
  }
  changes.push("Hook : réécrit dans ce ton.");
  return { ...concept, tone, hook: angle.hooks[tone], hookEdited: false, lastChanges: changes };
}

/** Réécrire le hook soi-même le verrouille : une régénération ne l'écrasera pas. */
export function editHook(concept: ConceptState, text: string): ConceptState {
  const hook = text.trim();
  if (hook === "" || hook === concept.hook) return concept;
  return {
    ...concept,
    hook,
    hookEdited: true,
    locks: { ...concept.locks, hook: true },
    lastChanges: ["Hook : réécrit par toi, et verrouillé."],
  };
}

export function toggleLock(concept: ConceptState, key: LockKey): ConceptState {
  if (FIXED_LOCKS.includes(key)) return concept;
  return { ...concept, locks: { ...concept.locks, [key]: !concept.locks[key] } };
}

export function setLanguage(concept: ConceptState, language: Language): ConceptState {
  if (concept.locks.language && language !== concept.language) {
    return { ...concept, lastChanges: ["La langue est verrouillée : rien n'a changé."] };
  }
  return {
    ...concept,
    language,
    arabicRequested: concept.arabicRequested || language === "ar",
  };
}

/**
 * Nouvelle version. Seuls les éléments non verrouillés bougent ; la liste rendue dit, élément par
 * élément, ce qui a changé et ce qui est resté.
 */
export function regenerate(concept: ConceptState, angle: AngleCard): ConceptState {
  const { locks } = concept;
  const changes: string[] = [];
  let { tone, hook, hookEdited, promiseTake, staging } = concept;

  if (locks.tone) {
    changes.push("Ton : inchangé (verrouillé).");
  } else {
    const next = HOOK_TONES[(HOOK_TONES.indexOf(tone) + 1) % HOOK_TONES.length] ?? tone;
    changes.push(`Ton : ${TONE_LABELS[tone]} → ${TONE_LABELS[next]}.`);
    tone = next;
  }

  if (locks.hook) {
    changes.push("Hook : inchangé (verrouillé).");
  } else if (locks.tone) {
    changes.push(
      "Hook : inchangé. Dans cette démonstration, il y a un hook par ton, et le ton est verrouillé.",
    );
  } else {
    hook = angle.hooks[tone];
    hookEdited = false;
    changes.push("Hook : nouvelle version, dans le nouveau ton.");
  }

  if (locks.promise) {
    changes.push("Promesse : inchangée (verrouillée).");
  } else {
    promiseTake = (promiseTake + 1) % angle.promise.length;
    changes.push("Promesse : autre formulation, dans le même cadre autorisé.");
  }

  if (locks.product) {
    changes.push("Produit et mise en scène : inchangés (verrouillés).");
  } else {
    staging = (staging + 1) % STAGINGS.length;
    changes.push("Mise en scène : nouveau décor. Le produit reste celui de la photo.");
  }

  changes.push(
    "Angle : inchangé (Creative North Star).",
    "Éléments interdits : inchangés.",
    "Langue : inchangée.",
  );
  return {
    ...concept,
    tone,
    hook,
    hookEdited,
    promiseTake,
    staging,
    take: concept.take + 1,
    lastChanges: changes,
  };
}

/** « Plus audacieux » = changer de niveau d'audace, donc d'angle : l'assistant le propose, sans le faire seul. */
export function bolderAngle(angle: AngleCard): AngleCard | null {
  return (
    ANGLES.filter(
      (item) => item.battlefieldId === angle.battlefieldId && item.audacity > angle.audacity,
    ).sort((a, b) => a.audacity - b.audacity)[0] ?? null
  );
}

// --- Fiche d'une créa ---------------------------------------------------------------------------

const CTA: Readonly<Record<HookTone, string>> = {
  simple: "Le lien est juste en dessous.",
  direct: "Regarde la page produit : le lien est en dessous.",
  funny: "Le lien est en dessous. Il ne mord pas.",
  premium: "Découvre-le sur la page produit.",
};

const VOICE_DIRECTION: Readonly<Record<HookTone, string>> = {
  simple: "Voix posée, phrases courtes, comme à une amie.",
  direct: "Voix franche, rythme rapide, aucune formule de politesse.",
  funny: "Voix complice, un sourire dans la voix, sans surjouer.",
  premium: "Voix calme et basse, silences assumés.",
};

const SCREEN_STYLE: Readonly<Record<HookTone, string>> = {
  simple: "Texte simple, une ligne à la fois.",
  direct: "Gros caractères, une idée par écran.",
  funny: "Texte façon message, apparition décalée.",
  premium: "Typographie fine, beaucoup d'espace.",
};

const OBJECTIVE_GOAL: Readonly<Record<Objective, string>> = {
  sell: "Donner envie d'aller voir la page produit et d'acheter.",
  launch: "Faire découvrir le produit à des personnes qui ne le connaissent pas.",
  relaunch: "Redonner envie à des personnes qui connaissent déjà le produit.",
  learn: "Vérifier si cet angle arrête le regard et fait cliquer.",
};

export const OBJECTIVE_EVENT: Readonly<Record<Objective, string>> = {
  sell: "Achat, avec l'ajout au panier comme signal intermédiaire.",
  launch: "Clic vers la page produit.",
  relaunch: "Ajout au panier.",
  learn: "Part des personnes qui regardent plus de 3 secondes, et taux de clic.",
};

/** Tout ce qui définit une créa, prêt à être décliné en sorties. */
export interface CreativeSpec {
  readonly product: DemoProduct;
  readonly battlefield: Battlefield;
  readonly angle: AngleCard;
  readonly northStar: NorthStar;
  readonly objective: Objective;
  readonly hook: string;
  readonly tone: HookTone;
  readonly promiseLine: string;
  readonly staging: string;
  readonly duration: Duration;
  readonly language: Language;
  readonly objection: string | null;
  readonly arabicRequested: boolean;
  readonly derjaDraft: string;
  readonly arabicDraft: string;
}

/** La créa principale du run : angle choisi, concept en cours, North Star. */
export function mainSpec(run: CreativeRun): CreativeSpec | null {
  const northStar = deriveNorthStar(run);
  const battlefield = findBattlefield(run.battlefieldId);
  const angle = findAngle(run.angleId);
  const { concept } = run;
  if (!northStar || !battlefield || !angle || !concept) return null;
  const edited = run.northStarEdits.promise;
  return {
    product: demoProduct(run.productId),
    battlefield,
    angle,
    northStar,
    objective: run.mission?.objective ?? "sell",
    hook: concept.hook,
    tone: concept.tone,
    // Une promesse réécrite par le commerçant dans le North Star s'impose à la pub.
    promiseLine: edited ?? angle.promise[concept.promiseTake] ?? angle.promise[0],
    staging: STAGINGS[concept.staging] ?? (STAGINGS[0] as string),
    duration: concept.duration,
    language: concept.language,
    objection: run.cards.objection.status === "confirmed" ? run.cards.objection.text : null,
    arabicRequested: concept.arabicRequested,
    derjaDraft: concept.derjaDraft,
    arabicDraft: concept.arabicDraft,
  };
}

export interface ScriptMoment {
  /** « 0–2 s ». */
  readonly time: string;
  readonly part: string;
  readonly voice: string;
  readonly image: string;
}

/** Script minuté : hook, tension, preuve, réassurance, appel à l'action (et l'objection en 30 s). */
export function scriptBeats(spec: CreativeSpec): readonly ScriptMoment[] {
  const { angle, battlefield, hook, promiseLine, tone } = spec;
  const [first, second, third] = angle.film;
  const cta = CTA[tone];
  if (spec.duration === 15) {
    return [
      { time: "0–2 s", part: "Hook", voice: hook, image: first },
      { time: "2–5 s", part: "Tension", voice: battlefield.voice, image: second },
      { time: "5–10 s", part: "Preuve", voice: angle.body, image: third },
      {
        time: "10–13 s",
        part: "Réassurance",
        voice: promiseLine,
        image: "Le flacon, tel que sur la photo de la page",
      },
      {
        time: "13–15 s",
        part: "Appel à l'action",
        voice: cta,
        image: "Le flacon et le nom du produit",
      },
    ];
  }
  return [
    { time: "0–3 s", part: "Hook", voice: hook, image: first },
    {
      time: "3–8 s",
      part: "Tension",
      voice: battlefield.voice,
      image: "Face caméra, sans mise en scène",
    },
    { time: "8–16 s", part: "Preuve", voice: angle.body, image: second },
    {
      time: "16–22 s",
      part: "Objection",
      voice: spec.objection
        ? `Tu hésites ? C'est normal. ${spec.objection}`
        : "Tu hésites ? C'est normal. Regarde bien ce qu'on te montre.",
      image: third,
    },
    {
      time: "22–27 s",
      part: "Réassurance",
      voice: promiseLine,
      image: "Le flacon, tel que sur la photo de la page",
    },
    {
      time: "27–30 s",
      part: "Appel à l'action",
      voice: cta,
      image: "Le flacon et le nom du produit",
    },
  ];
}

export const callToAction = (tone: HookTone): string => CTA[tone];
export const voiceDirection = (tone: HookTone): string => VOICE_DIRECTION[tone];

/** Texte affiché à l'écran : uniquement des faits observés sur la page, et le hook. */
export function screenTexts(spec: CreativeSpec): readonly string[] {
  return [
    spec.hook,
    `${spec.product.shortName} · ${spec.product.format} · ${priceText(spec.product)}`,
    CTA[spec.tone],
  ];
}

export function voiceOver(spec: CreativeSpec): string {
  return scriptBeats(spec)
    .map((beat) => beat.voice)
    .join(" ");
}

// --- Creative Prompt Engine ---------------------------------------------------------------------

export const OUTPUT_IDS = [
  "product",
  "copy",
  "script",
  "storyboard",
  "shots",
  "image_prompt",
  "video_prompt",
  "fr",
  "derja",
  "ar",
] as const;
export type OutputId = (typeof OUTPUT_IDS)[number];

export const OUTPUT_TITLES: Readonly<Record<OutputId, string>> = {
  product: "Description produit",
  copy: "Copy publicitaire",
  script: "Script vidéo",
  storyboard: "Storyboard",
  shots: "Shot list",
  image_prompt: "Prompt image",
  video_prompt: "Prompt vidéo",
  fr: "Version française",
  derja: "Version Derja tunisienne",
  ar: "Version arabe",
};

export interface OutputLine {
  readonly label: string | null;
  readonly text: string;
}

export interface EngineOutput {
  readonly id: OutputId;
  /** « 3. Script vidéo ». */
  readonly title: string;
  /** L'idée en une phrase simple, pour qui ne connaît pas le mot. */
  readonly note: string;
  /** `ready` : utilisable ; `to_review` : à écrire ou relire par un natif ; `not_requested` : non demandée. */
  readonly state: "ready" | "to_review" | "not_requested";
  readonly lines: readonly OutputLine[];
}

const line = (label: string | null, text: string): OutputLine => ({ label, text });

function frenchDate(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

function promptLayers(spec: CreativeSpec, kind: "image" | "video"): readonly OutputLine[] {
  const { northStar, angle, product, tone } = spec;
  const layers: OutputLine[] = [
    line("Creative North Star", `${northStar.angle} Promesse autorisée : ${northStar.promise}`),
    line("Objectif", OBJECTIVE_GOAL[spec.objective]),
    line("Audience", northStar.audience),
    line("Angle et tension", `${angle.name}. ${northStar.tension}`),
    line(
      "Rôle du produit",
      `Le flacon ${product.shortName} ${product.format}, exactement comme sur la photo de la page (à joindre comme image de référence). Ne pas redessiner l'étiquette, ni changer la forme ou la couleur.`,
    ),
    line("Mise en scène", `${spec.staging}. ${angle.film[0]}.`),
    kind === "image"
      ? line(
          "Exécution",
          `Photo réaliste, comme prise au téléphone, peau sans retouche. ${SCREEN_STYLE[tone]}`,
        )
      : line(
          "Exécution",
          `Vidéo réaliste, comme tournée au téléphone, ${spec.duration} secondes. ${VOICE_DIRECTION[tone]} Déroulé : ${scriptBeats(
            spec,
          )
            .map(
              (beat) => `${beat.time} ${beat.image.charAt(0).toLowerCase()}${beat.image.slice(1)}`,
            )
            .join(" ; ")}.`,
        ),
    line(
      "Contraintes de marque",
      "Nom du produit lisible. Aucun logo ni produit d'une autre marque.",
    ),
    line(
      "Conformité",
      "Aucune promesse de résultat, aucune comparaison de peau dans le temps, aucune mention médicale.",
    ),
    line(
      "Format",
      kind === "image"
        ? "Vertical 4:5 pour le fil, 9:16 pour les stories."
        : "Vertical 9:16, sous-titres lisibles sans le son.",
    ),
    line("Éléments à exclure", northStar.avoid.split("\n").join(" ; ")),
    line(
      "Critères de réussite",
      `On comprend en une seconde : « ${spec.hook} » Le produit est reconnaissable. Rien ne promet un résultat.`,
    ),
  ];
  return layers;
}

function localVersion(
  spec: CreativeSpec,
  language: "derja" | "ar",
  draft: string,
): readonly OutputLine[] {
  const name = LANGUAGE_LABELS[language];
  return [
    line(
      "Statut",
      draft.trim() === ""
        ? `À écrire avec une personne dont c'est la langue. Aucune ligne en ${name.toLowerCase()} n'est générée ici.`
        : "Écrite par toi. À faire relire par un natif avant diffusion.",
    ),
    line("Ta version", draft.trim() === "" ? "Pas encore écrite." : draft.trim()),
    line("Sens à garder · hook", spec.hook),
    line("Sens à garder · promesse", spec.promiseLine),
    line("Sens à garder · appel à l'action", CTA[spec.tone]),
    line(
      "À ne pas traduire",
      `Le nom du produit, le format (${spec.product.format}) et le prix (${priceText(spec.product)}).`,
    ),
  ];
}

/** Les dix sorties, toutes dérivées du même North Star. */
export function buildOutputs(spec: CreativeSpec): readonly EngineOutput[] {
  const { product, angle, hook, promiseLine, tone } = spec;
  const beats = scriptBeats(spec);
  const cta = CTA[tone];

  const outputs: Readonly<Record<OutputId, Omit<EngineOutput, "id" | "title">>> = {
    product: {
      note: "Ce que l'on sait du produit, trié : observé, promis, inconnu.",
      state: "ready",
      lines: [
        line("Produit", product.name),
        line(
          "Observé sur la page",
          `${product.kind.charAt(0).toUpperCase()}${product.kind.slice(1)}, flacon de ${product.format}, ${priceText(product)}, ${product.availability.toLowerCase()}. Page lue le ${frenchDate(product.observedAt)}.`,
        ),
        line(
          "Promis par la page, à prouver",
          `${product.pageClaims.join(" ; ")}. Rien de tout cela n'est repris dans cette créa.`,
        ),
        line(
          "Ingrédients cités par la page",
          `${product.citedIngredients.join(", ")}. À confirmer sur l'étiquette avant de les citer.`,
        ),
        line("Non renseigné", `${product.unknown.join(", ")}.`),
        line("Dans cette créa", promiseLine),
      ],
    },
    copy: {
      note: "Le texte de la publication : accroche, texte, promesse, appel à l'action.",
      state: "ready",
      lines: [
        line("Hook", hook),
        line("Texte", angle.body),
        line("Promesse", promiseLine),
        line("Appel à l'action", cta),
      ],
    },
    script: {
      note: `Ce qui est dit, seconde par seconde, en ${spec.duration} secondes.`,
      state: "ready",
      lines: [
        ...beats.map((beat) => line(`${beat.time} · ${beat.part}`, beat.voice)),
        line("Direction de voix", VOICE_DIRECTION[tone]),
      ],
    },
    storyboard: {
      note: "Ce que l'on voit, plan par plan.",
      state: "ready",
      lines: beats.map((beat, index) =>
        line(
          `Plan ${index + 1} · ${beat.time}`,
          `${beat.image}. À l'écran : « ${index === 0 ? hook : beat.part} ».`,
        ),
      ),
    },
    shots: {
      note: "La liste des plans à tourner, à cocher le jour du tournage.",
      state: "ready",
      lines: [
        line("Décor", spec.staging),
        line("Plan 1", `${angle.film[0]}. Plan fixe.`),
        line("Plan 2", `${angle.film[1]}. Gros plan.`),
        line("Plan 3", `${angle.film[2]}. Plan serré.`),
        line("Plan 4", "Le flacon seul, étiquette lisible, tel que sur la photo de la page."),
        line(
          "À respecter",
          "Vertical 9:16, lumière naturelle, pas de filtre sur la peau, aucune autre marque dans le cadre.",
        ),
      ],
    },
    image_prompt: {
      note: "La consigne à donner à un outil d'image. Rien n'est généré ici.",
      state: "ready",
      lines: promptLayers(spec, "image"),
    },
    video_prompt: {
      note: "La consigne à donner à un outil vidéo. Rien n'est généré ici.",
      state: "ready",
      lines: promptLayers(spec, "video"),
    },
    fr: {
      note: "La version complète en français, prête à tourner.",
      state: "ready",
      lines: [
        line("Voix off", voiceOver(spec)),
        ...screenTexts(spec).map((text, index) => line(`Texte à l'écran ${index + 1}`, text)),
        line("Style du texte", SCREEN_STYLE[tone]),
      ],
    },
    derja: {
      note: "La version en Derja. Elle s'écrit avec un natif : l'assistant n'invente aucune expression.",
      state: "to_review",
      lines: localVersion(spec, "derja", spec.derjaDraft),
    },
    ar: spec.arabicRequested
      ? {
          note: "La version en arabe, demandée par toi. À écrire et à faire relire.",
          state: "to_review",
          lines: localVersion(spec, "ar", spec.arabicDraft),
        }
      : {
          note: "Seulement si tu la demandes.",
          state: "not_requested",
          lines: [line("Statut", "Non demandée.")],
        },
  };

  return OUTPUT_IDS.map((id, index) => ({
    id,
    title: `${index + 1}. ${OUTPUT_TITLES[id]}`,
    ...outputs[id],
  }));
}

/** Une sortie en texte brut, pour le presse-papiers. */
export function outputText(output: EngineOutput): string {
  return [
    output.title,
    ...output.lines.map((item) => (item.label ? `${item.label} : ${item.text}` : item.text)),
  ].join("\n");
}

// --- Cohérence ----------------------------------------------------------------------------------

export interface AlignmentItem {
  readonly id: string;
  readonly label: string;
  readonly ok: boolean;
  readonly detail: string;
}

export interface Alignment {
  readonly items: readonly AlignmentItem[];
  /** Creative Alignment Score : points de cohérence tenus. Ce n'est pas une prévision de performance. */
  readonly score: number;
  readonly total: number;
}

/** Vérifie que la créa reste fidèle au North Star et aux règles de conformité. */
export function checkAlignment(spec: CreativeSpec, cards: KnowledgeCards): Alignment {
  const hookIssue = findComplianceIssues([spec.hook]).find((issue) => issue.severity === "block");
  const spoken = [
    spec.hook,
    spec.angle.body,
    spec.promiseLine,
    CTA[spec.tone],
    spec.battlefield.voice,
  ];
  const issues = findComplianceIssues(spoken);
  const blocking = issues.find((issue) => issue.severity === "block");
  const warning = issues.find((issue) => issue.severity === "warn");
  const allowed = [...spec.angle.promise, spec.northStar.promise];
  const proofReady = spec.angle.proofNeed === "none" || hasSolidProof(cards);

  const items: AlignmentItem[] = [
    {
      id: "hook",
      label: "Hook",
      ok: !hookIssue,
      detail: hookIssue
        ? `Le hook contient « ${hookIssue.match} » : à réécrire.`
        : "Le hook ne promet rien d'interdit.",
    },
    {
      id: "promise",
      label: "Promesse",
      ok: allowed.includes(spec.promiseLine),
      detail: allowed.includes(spec.promiseLine)
        ? "La promesse reste dans le cadre autorisé par le North Star."
        : "La promesse sort du cadre du North Star.",
    },
    {
      id: "claims",
      label: "Textes",
      ok: !blocking,
      detail: blocking
        ? `Un texte contient « ${blocking.match} » : interdit.`
        : warning
          ? `Rien d'interdit. À faire valider : « ${warning.match} ».`
          : "Aucun texte ne promet un résultat, un soin médical ou une garantie.",
    },
    {
      id: "proof",
      label: "Preuves",
      ok: proofReady,
      detail: proofReady
        ? "La créa n'utilise que des preuves que tu as."
        : `À réunir avant de tourner : ${spec.angle.proofNeeded}`,
    },
    {
      id: "product",
      label: "Produit",
      ok: true,
      detail: "Le produit est celui de la photo de la page, sans modification.",
    },
    {
      id: "language",
      label: "Langue",
      ok: spec.language === "fr",
      detail:
        spec.language === "fr"
          ? "Version française prête."
          : `La version en ${LANGUAGE_LABELS[spec.language].toLowerCase()} doit être écrite et relue par un natif avant diffusion.`,
    },
  ];
  return { items, score: items.filter((item) => item.ok).length, total: items.length };
}
