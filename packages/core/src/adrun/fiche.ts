import {
  PROBLEM_CHOICES,
  demoProduct,
  initialCards,
  isBroadAudience,
  priceText,
  type DemoProduct,
  type KnowledgeCard,
  type KnowledgeCards,
} from "../strategist/index.js";
import { FICHE_SLOTS, type AdRun, type Fiche, type FicheSlot, type FicheStatus } from "./types.js";

/**
 * Étapes 1 et 2 : ce que la page dit, puis cinq questions au plus, une par écran, avec de grosses
 * réponses à toucher. L'assistant relance une seule fois une réponse trop large ou trop vague ;
 * « Je ne sais pas » est toujours accepté et devient une hypothèse dite comme telle.
 */

// --- Étape 1 : lecture de la page ---------------------------------------------------------------

export interface PageReading {
  /** Faits affichés par la page. */
  readonly seen: readonly string[];
  /** Phrases de la page qui promettent un effet ou une qualité, sans preuve. */
  readonly toProve: readonly string[];
  /** Ce que la page ne dit pas. */
  readonly missing: readonly string[];
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

export function pageReading(product: DemoProduct): PageReading {
  return {
    seen: [
      capitalize(product.kind),
      `Format ${product.format}`,
      `Prix ${priceText(product)}`,
      product.availability,
    ],
    toProve: product.pageClaims,
    missing: product.unknown,
  };
}

/** « Mon avis » sur la page, en une phrase. */
export function productOpinion(product: DemoProduct): string {
  return product.pageClaims.length > 0
    ? "ta page promet beaucoup et ne prouve rien. Je ne reprendrai aucune promesse telle quelle dans tes pubs."
    : "ta page ne promet rien que tu ne puisses montrer. On peut s'appuyer dessus.";
}

// --- Étape 2 : les questions --------------------------------------------------------------------

export interface AdFollowUp {
  /** Pourquoi l'assistant relance. */
  readonly note: string;
  readonly ask: string;
  readonly options: readonly string[];
}

export interface AdQuestion {
  readonly slot: FicheSlot;
  readonly ask: string;
  readonly options: readonly string[];
  /** Hypothèse retenue quand le commerçant ne sait pas. */
  readonly fallback: string;
  /** Relance éventuelle : quand elle se déclenche, et ce qu'elle demande. */
  readonly followUp: (AdFollowUp & { readonly when: (answer: string) => boolean }) | null;
}

const priceOnly = (answer: string): boolean =>
  /^\s*(?:le\s+)?prix\s*\.?\s*$|^\s*(?:c'?est\s+)?(?:trop\s+)?cher\s*\.?\s*$/i.test(answer);

export function adQuestions(product: DemoProduct): readonly AdQuestion[] {
  const price = priceText(product);
  return [
    {
      slot: "audience",
      ask: `À qui veux-tu vendre ${product.shortName} en premier ?`,
      options: ["Les femmes de 25 à 35 ans", "Celles qui ont déjà essayé plusieurs sérums"],
      fallback: "Une personne qui a déjà acheté des soins sans être convaincue.",
      followUp: {
        when: isBroadAudience,
        note: "C'est trop large. Ces situations ne déclenchent pas le même achat.",
        ask: "Quel problème veux-tu traiter en premier ?",
        options: PROBLEM_CHOICES,
      },
    },
    {
      slot: "situation",
      ask: "Que se passe-t-il juste avant qu'elle cherche un sérum ?",
      options: [
        "Elle a essayé plusieurs produits, sans résultat",
        "Un mariage ou une sortie approche",
      ],
      fallback: "Elle a déjà acheté des soins qui l'ont déçue.",
      followUp: null,
    },
    {
      slot: "objection",
      ask: `Qu'est-ce qui la fait hésiter à ${price} ?`,
      options: [
        "Peur que ça ne marche pas, comme les autres",
        "Peur de recevoir un faux produit",
        "Le prix",
      ],
      fallback: "Peur d'être déçue une fois de plus.",
      followUp: {
        when: priceOnly,
        note: "« Le prix », c'est souvent ce qu'on dit quand on n'est pas convaincu.",
        ask: `Qu'est-ce qui manque pour que ${price} paraissent justifiés ?`,
        options: [
          "Savoir combien de temps dure le flacon",
          "Voir le produit en vrai, sa texture",
          "Être sûre qu'il convient à sa peau",
        ],
      },
    },
    {
      slot: "proof",
      ask: "Quelle preuve as-tu aujourd'hui ?",
      options: ["Le produit et son packaging", "Des avis clients, avec leur accord"],
      fallback: "Le produit et son packaging, rien d'autre pour l'instant.",
      followUp: null,
    },
    {
      slot: "forbidden",
      ask: "Qu'est-ce qu'on ne doit jamais promettre ?",
      options: ["Un résultat garanti", "Une guérison ou un effet médical", "Les deux"],
      fallback: "Par défaut : aucun résultat garanti, aucun effet médical.",
      followUp: null,
    },
  ];
}

export const emptyFiche = (): Fiche => ({
  audience: null,
  problem: null,
  situation: null,
  objection: null,
  proof: null,
  forbidden: null,
});

/** Nettoie une réponse écrite : espaces, majuscule initiale, 200 caractères au plus. */
export function tidyAnswer(raw: string): string {
  return capitalize(raw.trim().replace(/\s+/g, " ").slice(0, 200));
}

export interface AnswerUpdate {
  readonly fiche: Fiche;
  readonly question: number;
  readonly challenged: boolean;
}

type ClientState = Pick<AdRun, "fiche" | "question" | "challenged">;

/**
 * Enregistre une réponse (`null` = « Je ne sais pas »). Une réponse trop large ouvre une relance,
 * une seule fois : la réponse à la relance fait toujours avancer.
 */
export function answerAdQuestion(
  state: ClientState,
  product: DemoProduct,
  raw: string | null,
): AnswerUpdate {
  const question = adQuestions(product)[state.question];
  if (!question) return state;
  const text = raw === null ? null : tidyAnswer(raw);
  if (text === "") return state;
  const next = { question: state.question + 1, challenged: false };

  if (state.challenged) {
    // Sans réponse à la relance, on garde la première réponse telle quelle.
    if (text === null) return { fiche: state.fiche, ...next };
    if (question.slot === "audience") {
      return { fiche: { ...state.fiche, problem: { text, status: "confirmed" } }, ...next };
    }
    return {
      fiche: {
        ...state.fiche,
        objection: { text: `Le prix : ${lower(text)}.`, status: "confirmed" },
      },
      ...next,
    };
  }

  if (text === null) {
    return {
      fiche: { ...state.fiche, [question.slot]: { text: question.fallback, status: "hypothesis" } },
      ...next,
    };
  }
  const fiche: Fiche = { ...state.fiche, [question.slot]: { text, status: "confirmed" } };
  return question.followUp?.when(text)
    ? { fiche, question: state.question, challenged: true }
    : { fiche, ...next };
}

/** Ce que l'écran doit afficher : la question, ou sa relance. `null` quand tout est répondu. */
export function currentPrompt(
  state: Pick<AdRun, "question" | "challenged">,
  product: DemoProduct,
): AdFollowUp | null {
  const question = adQuestions(product)[state.question];
  if (!question) return null;
  if (state.challenged && question.followUp) return question.followUp;
  return { note: "", ask: question.ask, options: question.options };
}

// --- La fiche « Ce que j'ai compris » -----------------------------------------------------------

export interface FicheLine {
  readonly slot: FicheSlot;
  /** `null` : pas encore connu. */
  readonly text: string | null;
  readonly status: FicheStatus;
}

export function ficheLines(run: Pick<AdRun, "fiche" | "pageRead" | "productId">): FicheLine[] {
  const deducedProblem = run.pageRead
    ? initialCards(demoProduct(run.productId)).problem.text
    : null;
  return FICHE_SLOTS.map((slot) => {
    const answer = run.fiche[slot];
    if (answer) return { slot, text: answer.text, status: answer.status };
    return slot === "problem" && deducedProblem !== null
      ? { slot, text: deducedProblem, status: "deduced" }
      : { slot, text: null, status: "unknown" };
  });
}

/** Le « n » de « Fiche n/6 » : les lignes que l'assistant ne laisse plus à « Inconnu ». */
export function ficheCount(run: Pick<AdRun, "fiche" | "pageRead" | "productId">): number {
  return ficheLines(run).filter((line) => line.status !== "unknown").length;
}

/**
 * La fiche, vue comme les cartes du parcours en 11 étapes, pour réutiliser ses règles
 * (terrain conseillé, angle défendu, preuve solide ou non).
 */
export function ficheCards(run: Pick<AdRun, "fiche" | "productId">): KnowledgeCards {
  const base = initialCards(demoProduct(run.productId));
  const card = (slot: FicheSlot, fallback: KnowledgeCard): KnowledgeCard => {
    const answer = run.fiche[slot];
    return answer ? { status: answer.status, text: answer.text, note: null } : fallback;
  };
  return {
    ...base,
    audience: card("audience", base.audience),
    problem: card("problem", base.problem),
    situation: card("situation", base.situation),
    objection: card("objection", base.objection),
    proof: card("proof", base.proof),
  };
}
