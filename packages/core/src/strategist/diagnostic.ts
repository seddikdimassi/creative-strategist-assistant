import { findComplianceIssues, type ComplianceRule } from "../creative/compliance.js";
import { priceText, type DemoProduct } from "./demo.js";
import {
  CHALLENGE_LEVELS,
  type CardId,
  type ChallengeLevel,
  type ChatTurn,
  type DiagnosticState,
  type KnowledgeCard,
  type KnowledgeCards,
} from "./types.js";

/**
 * Diagnostic conversationnel (prototype scripté, sans modèle de langage).
 * Une question prioritaire à la fois, huit au plus. L'assistant conteste une réponse trop large,
 * trop vague ou risquée, une seule fois par question : il ne bloque jamais. « Je ne sais pas » est
 * toujours accepté, et devient une hypothèse dite comme telle.
 */

type Replies = Readonly<Record<ChallengeLevel, string>>;

interface CardPatch {
  readonly card: CardId;
  readonly value: KnowledgeCard;
}

interface Outcome {
  readonly patches: readonly CardPatch[];
  /** Ce que l'assistant répond avant de passer à la suite. */
  readonly ack: string;
}

interface Check {
  readonly id: string;
  /** Niveau de challenge à partir duquel l'assistant conteste. */
  readonly minLevel: ChallengeLevel;
  readonly test: (answer: string) => boolean;
  readonly reply: (answer: string) => Replies;
  readonly suggestions: readonly string[];
  readonly resolve: (first: string, followUp: string, dontKnow: boolean) => Outcome;
}

interface Question {
  readonly card: CardId;
  readonly ask: (product: DemoProduct) => string;
  readonly suggestions: readonly string[];
  /** Hypothèse retenue quand le commerçant ne sait pas. */
  readonly fallback: string;
  readonly checks: readonly Check[];
  /** La question porte sur les interdits : y citer « résultat garanti » est normal. */
  readonly skipCompliance?: boolean;
  readonly accept?: (answer: string) => Outcome;
}

const DONT_KNOW = "Je ne sais pas";

export function isDontKnow(text: string): boolean {
  return /je\s+(?:ne\s+)?sais\s+pas|aucune\s+id[ée]e|^\s*\?+\s*$/i.test(text);
}

const rank = (level: ChallengeLevel): number => CHALLENGE_LEVELS.indexOf(level);

const confirmed = (text: string, note: string | null = null): KnowledgeCard => ({
  status: "confirmed",
  text,
  note,
});
const hypothesis = (text: string, note: string | null = null): KnowledgeCard => ({
  status: "hypothesis",
  text,
  note,
});
const risk = (text: string, note: string): KnowledgeCard => ({ status: "risk", text, note });

/** « je veux cibler les femmes… » → « Les femmes… ». */
function tidy(answer: string): string {
  const text = answer
    .trim()
    .replace(/^(?:je\s+(?:veux|voudrais|souhaite)\s+)?(?:cibler|viser|toucher)\s+/i, "")
    .replace(/\s+/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const yes = (text: string): boolean => /^\s*oui\b/i.test(text);

export const PROBLEM_CHOICES = [
  "Les imperfections actuelles",
  "Les marques après l'acné",
  "Une routine trop compliquée",
] as const;

/** Une cible décrite seulement par l'âge ou le genre : trop large pour déclencher un achat précis. */
export function isBroadAudience(answer: string): boolean {
  const demographic =
    /femmes?|hommes?|filles?|gar[çc]ons?|jeunes|ados?|adultes|mamans?|tout le monde|\d{2}\s*(?:à|-|et|\/)\s*\d{2}\s*ans|\d{2}\s*ans/i;
  const specific =
    /acn[ée]|marques?|imperfections?|boutons?|routine|pores?|taches?|d[ée][çc]u|essay[ée]|sceptique|m[ée]fian|convaincu/i;
  return demographic.test(answer) && !specific.test(answer);
}

const PROBLEM_FOLLOW_UP =
  "Quel problème veux-tu traiter en premier : les imperfections actuelles, les marques après l'acné ou une routine trop compliquée ? Ces situations ne déclenchent pas le même achat.";

function problemCard(answer: string): KnowledgeCard {
  return confirmed(
    tidy(answer),
    /marques/i.test(answer) ? "Promettre un effet sur les marques demande une preuve." : null,
  );
}

const QUESTIONS: readonly Question[] = [
  {
    card: "audience",
    ask: (product) => `À qui veux-tu vendre ${product.shortName} en premier ?`,
    suggestions: [
      "Les femmes de 25 à 35 ans avec des problèmes de peau",
      "Celles qui ont déjà essayé plusieurs sérums sans être convaincues",
      DONT_KNOW,
    ],
    fallback: "Une personne qui a déjà acheté des soins sans être convaincue.",
    checks: [
      {
        id: "audience.too_broad",
        minLevel: "soft",
        test: isBroadAudience,
        reply: () => ({
          soft: `C'est un bon début, mais encore un peu large. ${PROBLEM_FOLLOW_UP}`,
          direct: `C'est encore trop large. ${PROBLEM_FOLLOW_UP}`,
          very_direct: `Trop large : à ce niveau, tu parles à tout le monde, donc à personne. ${PROBLEM_FOLLOW_UP}`,
        }),
        suggestions: [...PROBLEM_CHOICES, DONT_KNOW],
        resolve: (first, followUp, dontKnow) =>
          dontKnow
            ? {
                patches: [
                  {
                    card: "audience",
                    value: confirmed(
                      tidy(first),
                      "Encore large : le test dira qui répond vraiment.",
                    ),
                  },
                ],
                ack: "D'accord, on garde cette cible large pour l'instant. Je le note : le test devra la préciser.",
              }
            : {
                patches: [
                  { card: "audience", value: confirmed(tidy(first)) },
                  { card: "problem", value: problemCard(followUp) },
                ],
                ack: `Noté : ${lower(tidy(followUp))}. C'est plus précis : on tient une vraie situation d'achat.`,
              },
      },
    ],
  },
  {
    card: "problem",
    ask: () => "Quel problème veux-tu traiter en premier ?",
    suggestions: [...PROBLEM_CHOICES, DONT_KNOW],
    fallback: "Les imperfections actuelles.",
    checks: [],
    accept: (answer) => ({
      patches: [{ card: "problem", value: problemCard(answer) }],
      ack: "C'est noté.",
    }),
  },
  {
    card: "situation",
    ask: () => "Que se passe-t-il dans sa vie juste avant qu'elle cherche un sérum ?",
    suggestions: [
      "Elle a déjà essayé plusieurs produits sans être convaincue",
      "Elle découvre les sérums",
      "Un événement approche et elle veut se sentir bien",
      DONT_KNOW,
    ],
    fallback: "Elle a déjà acheté des soins qui l'ont déçue.",
    checks: [
      {
        id: "situation.wish",
        minLevel: "direct",
        test: (answer) =>
          /veut|veulent|aimerait|r[êe]ve|souhaite|belle peau|peau parfaite|peau nette/i.test(
            answer,
          ) &&
          !/apr[èe]s|quand|depuis|d[ée]j[àa]|essay[ée]|vient de|approche|en ce moment|d[ée]couvre/i.test(
            answer,
          ),
        reply: () => ({
          soft: "C'est ce qu'elle souhaite. Et juste avant : que s'est-il passé pour qu'elle se mette à chercher ?",
          direct:
            "Ça, c'est un souhait, pas une situation. Que s'est-il passé juste avant qu'elle se mette à chercher ?",
          very_direct:
            "Tout le monde veut ça : ce n'est pas une situation, c'est un vœu. Que s'est-il passé juste avant qu'elle se mette à chercher ?",
        }),
        suggestions: [
          "Elle a déjà essayé plusieurs produits sans être convaincue",
          "Un événement approche et elle veut se sentir bien",
          DONT_KNOW,
        ],
        resolve: (first, followUp, dontKnow) =>
          dontKnow
            ? {
                patches: [
                  {
                    card: "situation",
                    value: hypothesis(
                      tidy(first),
                      "Un souhait plus qu'une situation : à préciser.",
                    ),
                  },
                ],
                ack: "Je garde ta première réponse comme hypothèse.",
              }
            : {
                patches: [{ card: "situation", value: confirmed(tidy(followUp)) }],
                ack: "Voilà une situation. On peut construire dessus.",
              },
      },
    ],
  },
  {
    card: "desire",
    ask: () => "Qu'est-ce qu'elle espère vraiment, avec ses mots à elle ?",
    suggestions: [
      "Une routine simple qu'elle arrive à suivre",
      "Se sentir bien sans maquillage",
      "Arrêter de gaspiller son argent en produits",
      DONT_KNOW,
    ],
    fallback: "Se sentir bien dans sa peau sans y passer des heures.",
    checks: [],
  },
  {
    card: "objection",
    ask: (product) => `Qu'est-ce qui la fait hésiter au moment de payer ${priceText(product)} ?`,
    suggestions: [
      "Peur que ça ne marche pas, comme les autres",
      "Le prix",
      "Peur d'une réaction sur sa peau",
      DONT_KNOW,
    ],
    fallback: "Peur d'être déçue une fois de plus.",
    checks: [
      {
        id: "objection.price_only",
        minLevel: "direct",
        test: (answer) =>
          /^\s*(?:le\s+)?prix\s*\.?\s*$|^\s*(?:c'?est\s+)?(?:trop\s+)?cher\s*\.?\s*$/i.test(answer),
        reply: () => ({
          soft: "Le prix compte, oui. Qu'est-ce qui l'aiderait à trouver que 79 TND sont justifiés ?",
          direct:
            "« Le prix », c'est souvent ce qu'on dit quand on n'est pas convaincu. Qu'est-ce qui manque pour que 79 TND paraissent justifiés ?",
          very_direct:
            "Le prix n'est presque jamais la vraie raison. Qu'est-ce qui manque pour que 79 TND paraissent justifiés ?",
        }),
        suggestions: [
          "Savoir combien de temps dure le flacon",
          "Voir le produit en vrai, sa texture",
          "Être sûre qu'il convient à sa peau",
          DONT_KNOW,
        ],
        resolve: (_first, followUp, dontKnow) =>
          dontKnow
            ? {
                patches: [
                  {
                    card: "objection",
                    value: confirmed(
                      "Le prix.",
                      "La vraie raison derrière le prix reste à trouver.",
                    ),
                  },
                ],
                ack: "On garde « le prix », en sachant qu'il cache sans doute autre chose.",
              }
            : {
                patches: [
                  { card: "objection", value: confirmed(`Le prix : ${lower(tidy(followUp))}.`) },
                ],
                ack: "Là, on a une objection à laquelle une pub peut répondre.",
              },
      },
    ],
  },
  {
    card: "differentiation",
    ask: (product) => `Pourquoi ${product.shortName} plutôt qu'un autre sérum ?`,
    suggestions: [
      "La formule citée sur la page",
      "Il est formulé par des docteurs",
      "Le prix : 79 TND les 30 ml",
      DONT_KNOW,
    ],
    fallback: "À trouver : pour l'instant, rien de prouvé ne le distingue.",
    checks: [
      {
        id: "differentiation.doctors",
        minLevel: "soft",
        test: (answer) => /docteur|m[ée]decin|dermato|expert/i.test(answer),
        reply: () => ({
          soft: "La page dit « formulé par des docteurs ». C'est un argument fort, à condition de pouvoir le montrer. As-tu un nom ou un document ?",
          direct:
            "La page dit « formulé par des docteurs ». Peux-tu les nommer ou montrer un document ? Sinon, je ne l'utilise pas en pub.",
          very_direct:
            "« Formulé par des docteurs » : lesquels ? Sans nom ni document, cet argument n'existe pas. Qu'as-tu de concret ?",
        }),
        suggestions: ["Oui, j'ai un document", "Non, pas pour l'instant", DONT_KNOW],
        resolve: (_first, followUp) =>
          yes(followUp)
            ? {
                patches: [
                  {
                    card: "differentiation",
                    value: risk(
                      "Formulé par des docteurs (document à fournir).",
                      "Déclaré par toi. Je ne l'utilise qu'une fois le document vu.",
                    ),
                  },
                ],
                ack: "Parfait. Je le garde de côté jusqu'à ce que le document soit là.",
              }
            : {
                patches: [
                  {
                    card: "differentiation",
                    value: risk(
                      "Formulé par des docteurs : non prouvé.",
                      "Je ne l'utilise pas en pub.",
                    ),
                  },
                ],
                ack: "Alors je ne l'utilise pas. On trouvera une différence que tu peux montrer.",
              },
      },
      {
        id: "differentiation.formula",
        minLevel: "soft",
        test: (answer) => /formule|ingr[ée]dient|acide|niacinamide|zinc/i.test(answer),
        reply: () => ({
          soft: "La page cite l'acide salicylique, le zinc et le niacinamide, mais je n'ai pas la liste de l'étiquette. Peux-tu la confirmer, flacon en main ?",
          direct:
            "La page cite l'acide salicylique, le zinc et le niacinamide, mais je n'ai pas la liste d'ingrédients de l'étiquette. Peux-tu la confirmer, flacon en main ?",
          very_direct:
            "La page cite trois ingrédients, mais aucune liste complète. Sans l'étiquette sous les yeux, je ne cite rien. Tu peux la confirmer ?",
        }),
        suggestions: ["Oui, c'est écrit sur l'étiquette", "Je dois vérifier", DONT_KNOW],
        resolve: (_first, followUp) =>
          yes(followUp)
            ? {
                patches: [
                  {
                    card: "differentiation",
                    value: confirmed(
                      "La formule : acide salicylique, zinc, niacinamide (confirmés par toi sur l'étiquette).",
                      "Je cite les ingrédients, jamais un effet.",
                    ),
                  },
                ],
                ack: "Noté. Je peux citer ces ingrédients, sans leur prêter d'effet.",
              }
            : {
                patches: [
                  {
                    card: "differentiation",
                    value: risk(
                      "La formule citée sur la page.",
                      "À vérifier sur l'étiquette avant de citer un ingrédient.",
                    ),
                  },
                ],
                ack: "D'accord. Tant que l'étiquette n'est pas vérifiée, je ne cite aucun ingrédient.",
              },
      },
      {
        id: "differentiation.generic",
        minLevel: "soft",
        test: (answer) =>
          /qualit[ée]|meilleur|efficace|naturel|pas cher|\btop\b|bon produit/i.test(answer),
        reply: (answer) => {
          const quote = `« ${answer.trim().replace(/\.$/, "")} »`;
          return {
            soft: `${quote}, beaucoup de sérums le disent aussi. Qu'est-ce que toi, tu peux montrer ?`,
            direct: `${quote}, tous les sérums le disent. Qu'est-ce que toi seul peux montrer ?`,
            very_direct: `${quote} : c'est ce que dit chaque concurrent. Ce n'est pas une différence. Qu'est-ce que toi seul peux montrer ?`,
          };
        },
        suggestions: [
          "Le prix : 79 TND les 30 ml",
          "La marque et son histoire",
          "Rien de sûr pour l'instant",
        ],
        resolve: (first, followUp, dontKnow) =>
          dontKnow || /rien de s[ûu]r/i.test(followUp)
            ? {
                patches: [
                  {
                    card: "differentiation",
                    value: hypothesis(
                      tidy(first),
                      "Dit par tous les concurrents : à remplacer par un fait.",
                    ),
                  },
                ],
                ack: "C'est honnête. Je pars sans argument de différence, et on en cherchera un vrai.",
              }
            : {
                patches: [{ card: "differentiation", value: confirmed(tidy(followUp)) }],
                ack: "Ça, on peut le montrer.",
              },
      },
    ],
  },
  {
    card: "proof",
    ask: () => "Quelle preuve as-tu sous la main, aujourd'hui ?",
    suggestions: [
      "Le produit et son packaging",
      "Des avis clients écrits",
      "Des photos avant/après",
      "Aucune pour l'instant",
    ],
    fallback: "Le produit lui-même, et ce que la page affiche.",
    checks: [
      {
        id: "proof.before_after",
        minLevel: "soft",
        test: (answer) => /avant\s*\/?\s*(?:et\s+)?apr[èe]s/i.test(answer),
        reply: () => ({
          soft: "Les avant/après sont délicats : sans protocole, dates et accord écrit, je préfère ne pas les utiliser. As-tu autre chose de solide ?",
          direct:
            "Les avant/après sont les preuves les plus risquées : sans protocole, dates et accord écrit, je ne les utilise pas. As-tu autre chose de solide ?",
          very_direct:
            "Non. Un avant/après sans protocole ni accord écrit, c'est le meilleur moyen de faire refuser ta pub. Qu'as-tu d'autre ?",
        }),
        suggestions: [
          "Le produit et son packaging",
          "Des avis clients écrits, avec leur accord",
          "Rien d'autre pour l'instant",
        ],
        resolve: (_first, followUp, dontKnow) => ({
          patches: [
            {
              card: "proof",
              value: confirmed(
                dontKnow || /rien/i.test(followUp)
                  ? "Le produit et son packaging."
                  : tidy(followUp),
                "Avant/après écartés : ni protocole ni accord écrit.",
              ),
            },
          ],
          ack: "Très bien. Les avant/après restent de côté.",
        }),
      },
      {
        id: "proof.reviews",
        minLevel: "direct",
        test: (answer) => /avis|t[ée]moignage|commentaire/i.test(answer) && !/accord/i.test(answer),
        reply: () => ({
          soft: "As-tu l'accord de ces clientes pour montrer leurs avis ?",
          direct:
            "As-tu l'accord écrit de ces clientes pour montrer leurs avis ? Sans accord, je les garde hors de la pub.",
          very_direct:
            "Des avis, d'accord. Avec l'accord écrit des clientes ? Sans ça, ils ne sortent pas de ton téléphone.",
        }),
        suggestions: ["Oui, j'ai leur accord", "Non", DONT_KNOW],
        resolve: (_first, followUp) =>
          yes(followUp)
            ? {
                patches: [
                  { card: "proof", value: confirmed("Des avis clients écrits, avec accord.") },
                ],
                ack: "Alors on peut s'en servir.",
              }
            : {
                patches: [
                  {
                    card: "proof",
                    value: risk(
                      "Des avis clients, sans accord écrit.",
                      "Non utilisés tant que l'accord manque.",
                    ),
                  },
                ],
                ack: "Je les garde hors de la pub tant que tu n'as pas l'accord.",
              },
      },
    ],
    accept: (answer) =>
      /aucune|rien|pas de preuve/i.test(answer)
        ? {
            patches: [
              { card: "proof", value: confirmed("Aucune preuve de résultat pour l'instant.") },
            ],
            ack: "C'est utile de le savoir : je privilégie les angles qui n'ont pas besoin de preuve de résultat.",
          }
        : { patches: [{ card: "proof", value: confirmed(tidy(answer)) }], ack: "C'est noté." },
  },
  {
    card: "risk",
    ask: () => "Y a-t-il une chose qu'on ne doit jamais dire ou promettre ?",
    suggestions: ["Pas de résultat garanti", "Pas d'avant/après", "Rien de particulier"],
    fallback: "Rien de particulier de ton côté.",
    checks: [],
    skipCompliance: true,
    accept: (answer) => ({
      patches: [
        {
          card: "risk",
          value: confirmed(
            /rien/i.test(answer) ? "Rien de particulier de ton côté." : tidy(answer),
            "Je garde toujours : pas de résultat garanti, pas de promesse de santé, pas d'avant/après non prouvé.",
          ),
        },
      ],
      ack: "Noté. De mon côté, je garde toujours trois garde-fous : pas de résultat garanti, pas de promesse de santé, pas d'avant/après non prouvé.",
    }),
  },
];

export const DIAGNOSTIC_QUESTION_COUNT = QUESTIONS.length;

// --- Contestations communes à toutes les questions ----------------------------------------------

const RULE_WORDS: Readonly<Partial<Record<ComplianceRule, string>>> = {
  health_claim: "une promesse de santé",
  diagnosis: "un diagnostic",
  guaranteed_result: "un résultat garanti",
};

function blockingIssue(answer: string) {
  return findComplianceIssues([answer]).find((issue) => issue.severity === "block") ?? null;
}

const COMPLIANCE_CHECK = "compliance";
const TOO_SHORT_CHECK = "too_short";

function complianceReply(answer: string): Replies {
  const issue = blockingIssue(answer);
  const match = issue?.match ?? "";
  const kind = (issue && RULE_WORDS[issue.rule]) ?? "une promesse interdite";
  return {
    soft: `Attention : « ${match} » ressemble à ${kind}, et une pub n'a pas le droit de le dire sans preuve. Peux-tu le dire autrement, sans promettre de résultat ?`,
    direct: `Je ne peux pas reprendre « ${match} » : c'est ${kind}, interdit en pub sans preuve. Dis-le autrement : que voit ou ressent la personne, sans promesse de résultat ?`,
    very_direct: `Non. « ${match} », c'est ${kind} : la pub sera refusée, et c'est toi qui prends le risque. Reformule sans promettre de résultat.`,
  };
}

function resolveCompliance(question: Question, followUp: string, dontKnow: boolean): Outcome {
  if (dontKnow) {
    return {
      patches: [{ card: question.card, value: hypothesis(question.fallback) }],
      ack: `Je pars sur une hypothèse : « ${question.fallback} »`,
    };
  }
  if (blockingIssue(followUp)) {
    return {
      patches: [
        {
          card: question.card,
          value: risk(
            tidy(followUp),
            "Formulation à risque : je ne l'utiliserai pas telle quelle.",
          ),
        },
      ],
      ack: "Je le note comme un risque : je ne l'écrirai pas ainsi dans une pub.",
    };
  }
  return {
    patches: [{ card: question.card, value: confirmed(tidy(followUp)) }],
    ack: "Merci, c'est une formulation que je peux utiliser.",
  };
}

interface Triggered {
  readonly id: string;
  readonly replies: Replies;
  readonly suggestions: readonly string[];
}

function firstChallenge(
  question: Question,
  answer: string,
  level: ChallengeLevel,
): Triggered | null {
  if (!question.skipCompliance && blockingIssue(answer)) {
    return { id: COMPLIANCE_CHECK, replies: complianceReply(answer), suggestions: [DONT_KNOW] };
  }
  const check = question.checks.find(
    (item) => rank(level) >= rank(item.minLevel) && item.test(answer),
  );
  if (check) return { id: check.id, replies: check.reply(answer), suggestions: check.suggestions };
  const words = answer.trim().split(/\s+/).filter(Boolean).length;
  if (level === "very_direct" && words < 3 && !question.suggestions.includes(answer.trim())) {
    return {
      id: TOO_SHORT_CHECK,
      replies: {
        soft: "Peux-tu en dire un peu plus ?",
        direct: "C'est court. Peux-tu en dire un peu plus ?",
        very_direct:
          "Trop court pour en faire quelque chose. Donne-moi une phrase, comme tu le dirais à un ami.",
      },
      suggestions: [DONT_KNOW],
    };
  }
  return null;
}

// --- Déroulé ------------------------------------------------------------------------------------

export interface DiagnosticContext {
  readonly product: DemoProduct;
  readonly challenge: ChallengeLevel;
  readonly cards: KnowledgeCards;
  readonly diagnostic: DiagnosticState;
}

export interface DiagnosticUpdate {
  readonly cards: KnowledgeCards;
  readonly diagnostic: DiagnosticState;
}

const assistant = (
  kind: ChatTurn["kind"],
  text: string,
  suggestions: readonly string[] = [],
): ChatTurn => ({ from: "assistant", kind, text, suggestions });

/** Prochaine question utile : on saute ce que le commerçant a déjà confirmé. */
function nextIndex(cards: KnowledgeCards, from: number): number {
  for (let index = from; index < QUESTIONS.length; index += 1) {
    const question = QUESTIONS[index];
    if (question && cards[question.card].status !== "confirmed") return index;
  }
  return QUESTIONS.length;
}

const INTRO: Replies = {
  soft: "Je te pose quelques questions, une à la fois. Si tu ne sais pas, dis-le : je partirai sur une hypothèse, et je te le dirai.",
  direct:
    "Je te pose quelques questions, une à la fois. Si tu ne sais pas, dis-le : je partirai sur une hypothèse, et je te le dirai. Si une réponse est trop vague, je te le dirai aussi.",
  very_direct:
    "Je te pose quelques questions, une à la fois. « Je ne sais pas » est une bonne réponse. Une réponse vague n'en est pas une : je te reprendrai.",
};

const CLOSING =
  "J'ai ce qu'il me faut pour te proposer des terrains. Ce qui reste flou est marqué comme hypothèse : le test le vérifiera.";

export function emptyDiagnostic(): DiagnosticState {
  return { turns: [], questionIndex: 0, pending: null, done: false };
}

function askOrClose(
  context: DiagnosticContext,
  cards: KnowledgeCards,
  turns: readonly ChatTurn[],
  from: number,
): DiagnosticUpdate {
  const index = nextIndex(cards, from);
  const question = QUESTIONS[index];
  if (!question) {
    return {
      cards,
      diagnostic: {
        turns: [...turns, assistant("note", CLOSING)],
        questionIndex: QUESTIONS.length,
        pending: null,
        done: true,
      },
    };
  }
  return {
    cards,
    diagnostic: {
      turns: [...turns, assistant("question", question.ask(context.product), question.suggestions)],
      questionIndex: index,
      pending: null,
      done: false,
    },
  };
}

/** Ouvre la conversation : un mot d'accueil, puis la première question. */
export function startDiagnostic(context: DiagnosticContext): DiagnosticUpdate {
  if (context.diagnostic.turns.length > 0) {
    return { cards: context.cards, diagnostic: context.diagnostic };
  }
  return askOrClose(context, context.cards, [assistant("intro", INTRO[context.challenge])], 0);
}

function apply(cards: KnowledgeCards, patches: readonly CardPatch[]): KnowledgeCards {
  return patches.reduce<KnowledgeCards>(
    (current, patch) => ({ ...current, [patch.card]: patch.value }),
    cards,
  );
}

/** Enregistre une réponse du commerçant : contestation, ou mise à jour des cartes et question suivante. */
export function answerDiagnostic(context: DiagnosticContext, raw: string): DiagnosticUpdate {
  const text = raw.trim();
  const { diagnostic, cards } = context;
  const question = QUESTIONS[diagnostic.questionIndex];
  if (text === "" || diagnostic.done || !question) return { cards, diagnostic };

  const turns: ChatTurn[] = [
    ...diagnostic.turns,
    { from: "user", kind: "answer", text, suggestions: [] },
  ];
  const dontKnow = isDontKnow(text);

  let outcome: Outcome;
  if (diagnostic.pending) {
    // Deuxième réponse : on enregistre quoi qu'il arrive, l'assistant ne conteste qu'une fois.
    const { checkId, firstAnswer } = diagnostic.pending;
    const check = question.checks.find((item) => item.id === checkId);
    outcome = check
      ? check.resolve(firstAnswer, text, dontKnow)
      : checkId === COMPLIANCE_CHECK
        ? resolveCompliance(question, text, dontKnow)
        : dontKnow
          ? {
              patches: [{ card: question.card, value: hypothesis(question.fallback) }],
              ack: `Je pars sur une hypothèse : « ${question.fallback} »`,
            }
          : {
              patches: [{ card: question.card, value: confirmed(tidy(text)) }],
              ack: "C'est noté.",
            };
  } else if (dontKnow) {
    outcome = {
      patches: [
        { card: question.card, value: hypothesis(question.fallback, "Hypothèse de l'assistant.") },
      ],
      ack: `Pas de souci. Je pars sur une hypothèse : « ${question.fallback} » Le test la vérifiera.`,
    };
  } else {
    const challenge = firstChallenge(question, text, context.challenge);
    if (challenge) {
      return {
        cards,
        diagnostic: {
          ...diagnostic,
          turns: [
            ...turns,
            assistant("challenge", challenge.replies[context.challenge], challenge.suggestions),
          ],
          pending: { checkId: challenge.id, firstAnswer: text },
        },
      };
    }
    outcome = question.accept
      ? question.accept(text)
      : { patches: [{ card: question.card, value: confirmed(tidy(text)) }], ack: "C'est noté." };
  }

  const nextCards = apply(cards, outcome.patches);
  return askOrClose(
    context,
    nextCards,
    [...turns, assistant("note", outcome.ack)],
    diagnostic.questionIndex + 1,
  );
}

/** Le commerçant a-t-il une preuve qu'on peut montrer, au-delà du produit lui-même ? */
export function hasSolidProof(cards: KnowledgeCards): boolean {
  const { status, text } = cards.proof;
  return (
    status === "confirmed" &&
    text !== null &&
    /avis|t[ée]moignage|[ée]tude|mesure|certificat|document/i.test(text) &&
    !/sans accord|aucune/i.test(text)
  );
}

/** Nombre de cartes que l'assistant ne tient pas du commerçant. */
export function openCards(cards: KnowledgeCards): number {
  return Object.values(cards).filter((card) => card.status !== "confirmed").length;
}
