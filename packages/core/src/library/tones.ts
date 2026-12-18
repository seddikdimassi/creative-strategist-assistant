import { nourBrief } from "./example.js";
import { DRAFT, type AwarenessLevel, type ConceptOrigin, type Tone } from "./types.js";

/**
 * Tons. Les exemples disent tous le même message (Nour rend les mains plus douces, sans coller),
 * pour qu'on entende la différence de ton. Les formulations en Derja viendront du lexique relu.
 */
export const TONES: readonly Tone[] = [
  {
    id: "tone.close",
    kind: "tone",
    label: "Proche et familier",
    summary: "Comme une amie qui conseille : simple, direct, chaleureux.",
    explanation:
      "Parler comme une amie qui donne un conseil : des phrases simples, directes et chaleureuses.",
    example: {
      brief: nourBrief(),
      lines: [
        {
          label: "Exemple",
          text: "Franchement, essaie Nour : tes mains sont toutes douces, et ça ne colle pas à ton téléphone.",
        },
      ],
    },
    do: ["Phrases courtes, tutoiement si la marque l'accepte.", "Situations du quotidien."],
    dont: ["Jargon technique.", "Familiarité qui frôle la moquerie."],
    whenToUse: ["Produits du quotidien, cible jeune ou large, formats UGC."],
    avoidWhen: ["Marque premium qui vouvoie."],
    requires: [],
    guardrails: ["Rester respectueux : pas de remarque sur le physique."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "tone.expert",
    kind: "tone",
    label: "Expert et pédagogue",
    summary: "On explique comment et pourquoi ça marche, avec précision.",
    explanation:
      "Expliquer comment le produit fonctionne et pourquoi, avec des mots précis mais compréhensibles. Ça rassure les clients qui comparent avant d'acheter.",
    example: {
      brief: nourBrief(),
      lines: [
        {
          label: "Exemple",
          text: "Nour associe le beurre de karité à une texture non grasse : les mains sont plus douces, sans film collant.",
        },
      ],
    },
    do: ["Expliquer la composition et l'usage.", "Citer seulement des éléments confirmés."],
    dont: ["Termes médicaux ou promesses thérapeutiques.", "Chiffres non prouvés."],
    whenToUse: ["Composition ou mode d'action à expliquer, cible qui compare."],
    avoidWhen: ["Composition inconnue."],
    requires: [{ kind: "topic_known", topics: ["ingredients", "differentiation"] }],
    guardrails: ["Aucun diagnostic, aucune allégation de santé."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "tone.humor",
    kind: "tone",
    label: "Humour",
    summary: "Faire sourire avec une situation que tout le monde reconnaît.",
    explanation:
      "Faire sourire avec une situation du quotidien que tout le monde connaît. On rit de la situation, jamais d'une personne.",
    example: {
      brief: nourBrief(),
      lines: [
        {
          label: "Exemple",
          text: "Ton téléphone mérite mieux que des traces de crème. Nour : mains douces, écran propre.",
        },
      ],
      dont: {
        text: "Se moquer de mains « de grand-mère » ou du physique de quelqu'un.",
        why: "L'humour qui vise une personne ou un physique blesse et fait fuir les clients.",
      },
    },
    do: ["Rire d'une situation, jamais d'une personne."],
    dont: [
      "Se moquer du physique, de la région, de la religion ou d'un groupe.",
      "Humour sur un sujet de santé.",
    ],
    whenToUse: ["Produit léger, situation du quotidien amusante."],
    avoidWhen: ["Sujet intime ou complexant.", "Produit de santé."],
    requires: [],
    guardrails: ["Respect strict des interdits culturels et du brief."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "tone.reassuring",
    kind: "tone",
    label: "Rassurant et bienveillant",
    summary: "On répond aux doutes avec calme : livraison, usage, confiance.",
    explanation:
      "Répondre calmement aux doutes avant qu'ils bloquent l'achat : la livraison, le paiement, l'usage.",
    example: {
      brief: nourBrief(
        "Objection citée par les clients : peur que la crème colle. Livraison confirmée : partout en Tunisie.",
      ),
      lines: [
        {
          label: "Exemple",
          text: "Tu hésites ? Tu paies seulement à la livraison, partout en Tunisie. Et la texture ne colle pas.",
        },
      ],
    },
    do: [
      "Répondre aux objections connues.",
      "Donner les conditions réelles (livraison, paiement).",
    ],
    dont: ["Minimiser un vrai doute.", "Promettre ce que la marque ne garantit pas."],
    whenToUse: ["Objections de confiance fortes, premier achat en ligne."],
    avoidWhen: [],
    requires: [{ kind: "topic_known", topics: ["objections", "delivery"] }],
    guardrails: ["Les réponses s'appuient sur le brief."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "tone.premium",
    kind: "tone",
    label: "Premium et élégant",
    summary: "Sobre, soigné, centré sur la qualité et l'expérience.",
    explanation:
      "Peu de mots, bien choisis, centrés sur la qualité et le plaisir d'utilisation. Pas de promotion criarde.",
    example: {
      brief: nourBrief(),
      lines: [
        {
          label: "Exemple",
          text: "Nour. Beurre de karité, texture non grasse. Des mains douces, simplement.",
        },
      ],
    },
    do: ["Peu de mots, visuels soignés.", "Mettre en avant la qualité réelle."],
    dont: ["Pression promotionnelle.", "Prix barrés tapageurs."],
    whenToUse: ["Produit haut de gamme, marque établie."],
    avoidWhen: ["Offre promotionnelle agressive."],
    requires: [],
    guardrails: ["« Haut de gamme » s'appuie sur des éléments réels."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "tone.energetic",
    kind: "tone",
    label: "Énergique et promo",
    summary: "Rythme rapide, offre en avant, appel à l'action clair.",
    explanation:
      "Un rythme rapide, l'offre mise en avant dès le début, et un appel à l'action très clair. Pour une vraie promotion.",
    example: {
      brief: nourBrief("Offre confirmée : 2 tubes achetés = 1 offert, jusqu'au 31 mars."),
      lines: [
        {
          label: "Exemple",
          text: "2 achetés, le 3e offert, jusqu'au 31 mars ! Mains douces, zéro effet gras. Commande maintenant, paiement à la livraison !",
        },
      ],
    },
    do: ["Offre claire dès le début.", "Appel à l'action simple."],
    dont: ["Fausse urgence.", "Accumulation de superlatifs."],
    whenToUse: ["Promotion réelle, période forte (soldes, fêtes)."],
    avoidWhen: ["Aucune offre."],
    requires: [{ kind: "topic_known", topics: ["offer"] }],
    guardrails: ["L'offre citée est celle du brief."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "tone.aspirational",
    kind: "tone",
    label: "Inspirant",
    summary: "On montre la personne telle qu'elle veut se voir.",
    explanation:
      "Montrer la personne telle qu'elle aimerait se voir, dans une scène réaliste et valorisante.",
    example: {
      brief: nourBrief(),
      lines: [
        {
          label: "Exemple",
          text: "Ta journée est bien remplie ; tes mains, elles, restent douces. Nour, ton petit moment à toi.",
        },
      ],
    },
    do: ["Montrer un usage réaliste et valorisant."],
    dont: ["Corps ou résultats irréalistes.", "Promesse de transformation garantie."],
    whenToUse: ["Produit lié à l'image de soi, au style, au bien-être."],
    avoidWhen: ["Cible complexée sur le sujet : risque de culpabiliser."],
    requires: [],
    guardrails: ["Pas de retouche trompeuse ni de résultat garanti."],
    origin: null,
    ...DRAFT,
  },
];

const SCHWARTZ: ConceptOrigin = {
  author: "Eugene Schwartz",
  work: "Breakthrough Advertising",
  year: 1966,
};

/** Niveaux de conscience du prospect, du moins au plus informé. */
export const AWARENESS_LEVELS: readonly AwarenessLevel[] = [
  {
    id: "awareness.unaware",
    kind: "awareness",
    order: 1,
    label: "Ne se sait pas concerné",
    summary:
      "La personne ne pense pas avoir de problème : on part d'une situation qu'elle reconnaît.",
    explanation:
      "La personne ne pense même pas avoir un problème. On part donc d'une situation qu'elle vit tous les jours, pas du produit.",
    example: {
      brief: nourBrief(),
      lines: [
        {
          label: "Accroche",
          text: "Combien de fois par jour tu te laves les mains ? Et tes mains, elles en pensent quoi ?",
        },
      ],
    },
    suggestedFrameworks: ["framework.hook_story_offer", "framework.bab"],
    whenToUse: ["Produit nouveau ou besoin peu conscient."],
    avoidWhen: [],
    requires: [],
    guardrails: ["Ne pas créer de complexe pour vendre une solution."],
    origin: SCHWARTZ,
    ...DRAFT,
  },
  {
    id: "awareness.problem",
    kind: "awareness",
    order: 2,
    label: "Connaît le problème",
    summary: "Elle sait qu'elle a un problème, pas encore qu'une solution existe.",
    explanation:
      "Elle sait qu'elle a un problème, mais ne connaît pas encore de solution. On nomme son problème avec ses mots, puis on montre qu'une solution existe.",
    example: {
      brief: nourBrief("Problème cité par les clients : mains qui tiraillent en hiver."),
      lines: [
        {
          label: "Accroche",
          text: "Mains qui tiraillent l'hiver ? Il existe des crèmes qui ne collent pas.",
        },
      ],
    },
    suggestedFrameworks: ["framework.pas", "framework.bab"],
    whenToUse: ["Problème courant, nommé par les clients."],
    avoidWhen: [],
    requires: [{ kind: "topic_known", topics: ["problem"] }],
    guardrails: ["Nommer le problème sans le dramatiser."],
    origin: SCHWARTZ,
    ...DRAFT,
  },
  {
    id: "awareness.solution",
    kind: "awareness",
    order: 3,
    label: "Connaît les solutions",
    summary: "Elle connaît le type de solution, pas ce produit : on montre la différence.",
    explanation:
      "Elle sait que des crèmes pour les mains existent, mais ne connaît pas la vôtre. On montre ce qui la rend différente.",
    example: {
      brief: nourBrief(),
      lines: [
        {
          label: "Accroche",
          text: "Une crème mains de plus ? Celle-ci est au beurre de karité, et elle ne colle pas.",
        },
      ],
    },
    suggestedFrameworks: ["framework.fab", "framework.4p"],
    whenToUse: ["Marché où le type de produit est connu."],
    avoidWhen: [],
    requires: [{ kind: "topic_known", topics: ["differentiation", "ingredients"] }],
    guardrails: ["Pas de dénigrement des concurrents."],
    origin: SCHWARTZ,
    ...DRAFT,
  },
  {
    id: "awareness.product",
    kind: "awareness",
    order: 4,
    label: "Connaît le produit",
    summary: "Elle connaît le produit mais hésite : on lève les objections et on prouve.",
    explanation:
      "Elle connaît déjà votre produit (elle a vu une pub, visité la page) mais hésite encore. On répond à ses doutes et on apporte des preuves.",
    example: {
      brief: nourBrief("Preuve : 120 avis vérifiés, note moyenne 4,6/5."),
      lines: [
        {
          label: "Accroche",
          text: "Tu as déjà vu Nour passer ? 4,6/5 sur 120 avis vérifiés, et tu paies à la livraison.",
        },
      ],
    },
    suggestedFrameworks: ["framework.4p", "framework.pastor"],
    whenToUse: ["Reciblage, visiteurs de la boutique."],
    avoidWhen: [],
    requires: [{ kind: "topic_known", topics: ["objections", "proof"] }],
    guardrails: ["Preuves réelles uniquement."],
    origin: SCHWARTZ,
    ...DRAFT,
  },
  {
    id: "awareness.most",
    kind: "awareness",
    order: 5,
    label: "Prête à acheter",
    summary: "Elle attend la bonne occasion : on donne l'offre, clairement.",
    explanation:
      "Elle est prête à acheter et attend juste la bonne occasion. On lui donne l'offre, clairement, sans détour.",
    example: {
      brief: nourBrief(
        "Prix affiché sur la page : 29 DT.",
        "Offre confirmée : 2 tubes achetés = 1 offert, jusqu'au 31 mars.",
      ),
      lines: [
        {
          label: "Accroche",
          text: "Nour à 29 DT, et jusqu'au 31 mars : 2 achetés, le 3e offert.",
        },
      ],
    },
    suggestedFrameworks: ["framework.hook_story_offer", "framework.aida"],
    whenToUse: ["Clients existants, paniers abandonnés."],
    avoidWhen: [],
    requires: [{ kind: "topic_known", topics: ["offer", "price"] }],
    guardrails: ["Offre exacte, sans fausse urgence."],
    origin: SCHWARTZ,
    ...DRAFT,
  },
];
