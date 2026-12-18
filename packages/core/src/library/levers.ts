import { nourBrief } from "./example.js";
import { DRAFT, type ConceptOrigin, type Lever } from "./types.js";

const INFLUENCE: ConceptOrigin = { author: "Robert Cialdini", work: "Influence", year: 1984 };

/**
 * Leviers psychologiques. Un levier sans appui réel devient une tromperie (fausse urgence, faux avis) :
 * chacun déclare le fait confirmé qu'il exige, et reste indisponible sans lui.
 */
export const LEVERS: readonly Lever[] = [
  {
    id: "lever.urgency",
    kind: "lever",
    label: "Urgence",
    summary: "Une raison réelle d'agir maintenant : une offre qui se termine à une date donnée.",
    explanation:
      "Donner une vraie raison d'agir maintenant : une offre qui se termine à une date précise. Ça marche parce qu'on n'aime pas rater une bonne affaire, mais seulement si la date est vraie.",
    example: {
      brief: nourBrief(
        "Offre confirmée par la marque : 2 achetés = 1 offert, jusqu'au 31 mars inclus.",
      ),
      lines: [
        { label: "Accroche", text: "Jusqu'au 31 mars seulement : 2 tubes achetés, le 3e offert." },
      ],
      dont: {
        text: "« Dernières heures ! » publié tous les jours, ou un compte à rebours qui recommence.",
        why: "La date est fausse : c'est une pratique trompeuse, et vos clients finissent par s'en rendre compte.",
      },
    },
    risk: "high",
    whenToUse: ["Offre limitée dans le temps, avec une date de fin réelle."],
    avoidWhen: ["Offre permanente présentée comme exceptionnelle."],
    requires: [
      { kind: "topic_known", topics: ["offer"] },
      { kind: "confirmed_fact", fact: "real_deadline" },
    ],
    guardrails: [
      "Jamais de compte à rebours qui se relance ni de « dernier jour » répété.",
      "La date annoncée est respectée.",
    ],
    origin: null,
    ...DRAFT,
  },
  {
    id: "lever.scarcity",
    kind: "lever",
    label: "Rareté",
    summary: "Le produit ou l'offre est réellement limité en quantité.",
    explanation:
      "Dire que le produit ou l'offre existe en quantité limitée. Ça aide à se décider vite, mais seulement si la quantité annoncée est exacte.",
    example: {
      brief: nourBrief(
        "Stock confirmé par la marque : édition parfum fleur d'oranger, 200 tubes, pas de réassort.",
      ),
      lines: [
        {
          label: "Accroche",
          text: "Édition fleur d'oranger : 200 tubes seulement, et pas de réassort.",
        },
      ],
      dont: {
        text: "« Plus que 3 pièces ! » alors que le stock est plein.",
        why: "Une rareté inventée trompe le client et peut être sanctionnée.",
      },
    },
    risk: "high",
    whenToUse: ["Stock réellement limité ou série limitée."],
    avoidWhen: ["Stock suffisant : « plus que 3 pièces » serait faux."],
    requires: [
      { kind: "topic_known", topics: ["stock"] },
      { kind: "confirmed_fact", fact: "real_stock_limit" },
    ],
    guardrails: ["Les quantités annoncées sont exactes."],
    origin: INFLUENCE,
    ...DRAFT,
  },
  {
    id: "lever.fomo",
    kind: "lever",
    label: "FOMO (peur de rater)",
    summary:
      "La crainte de passer à côté : combine une urgence ou une rareté réelle avec le fait que d'autres en profitent.",
    explanation:
      "La peur de passer à côté : on combine une limite réelle (une date ou un stock) avec le fait que d'autres clients en profitent déjà. C'est puissant, donc à manier avec beaucoup de précautions.",
    example: {
      brief: nourBrief(
        "Offre confirmée : 2 achetés = 1 offert, jusqu'au 31 mars.",
        "Preuve : 120 avis vérifiés, note moyenne 4,6/5.",
      ),
      lines: [
        {
          label: "Accroche",
          text: "120 clients ont déjà donné leur avis (4,6/5), et l'offre 2 achetés = 1 offert s'arrête le 31 mars.",
        },
      ],
      dont: {
        text: "« Tout le monde l'a déjà, sauf toi ! »",
        why: "Fausse affluence et culpabilisation : aucun chiffre réel derrière, et on met la personne mal à l'aise.",
      },
    },
    risk: "high",
    whenToUse: ["Offre réellement limitée ET clients réels qui en parlent."],
    avoidWhen: [
      "Aucune limite réelle (ni date, ni stock).",
      "Produit de santé : la pression d'achat y est particulièrement inappropriée.",
    ],
    requires: [
      { kind: "topic_known", topics: ["offer", "stock"] },
      { kind: "confirmed_fact", fact: "real_deadline" },
      { kind: "confirmed_fact", fact: "verifiable_reviews" },
    ],
    guardrails: [
      "Pas de fausse affluence (« tout le monde l'achète ») sans chiffres réels.",
      "Pas de culpabilisation ni de pression excessive.",
    ],
    origin: null,
    ...DRAFT,
  },
  {
    id: "lever.social_proof",
    kind: "lever",
    label: "Preuve sociale",
    summary: "D'autres clients, réels, ont acheté et en parlent.",
    explanation:
      "Montrer que d'autres clients, réels, ont acheté et sont contents. On fait plus confiance à des clients qu'à la marque elle-même.",
    example: {
      brief: nourBrief(
        "Preuve : 120 avis vérifiés, note moyenne 4,6/5. Avis publié avec accord : « Enfin une crème qui ne colle pas au volant. »",
      ),
      lines: [
        {
          label: "Preuve",
          text: "« Enfin une crème qui ne colle pas au volant. » Avis client vérifié, 4,6/5 sur 120 avis.",
        },
      ],
      dont: {
        text: "Écrire soi-même des avis, ou retoucher un vrai avis pour le rendre plus flatteur.",
        why: "Un faux avis est une tromperie ; un témoignage joué par un acteur doit être présenté comme une mise en scène.",
      },
    },
    risk: "medium",
    whenToUse: ["Avis, commentaires ou témoignages réels et autorisés."],
    avoidWhen: ["Aucun avis vérifiable."],
    requires: [
      { kind: "topic_known", topics: ["proof"] },
      { kind: "confirmed_fact", fact: "verifiable_reviews" },
    ],
    guardrails: [
      "Jamais d'avis inventé, acheté ou réécrit.",
      "Un témoignage mis en scène est présenté comme tel.",
    ],
    origin: INFLUENCE,
    ...DRAFT,
  },
  {
    id: "lever.authority",
    kind: "lever",
    label: "Autorité",
    summary: "Une personne compétente et réelle recommande le produit.",
    explanation:
      "Une personne compétente et réelle (pharmacienne, esthéticienne diplômée…) recommande le produit. Ça rassure, à condition que la personne, son métier et son accord soient vrais.",
    example: {
      brief: nourBrief(
        "Recommandation réelle et autorisée : Leïla (personne fictive), esthéticienne diplômée, utilise Nour dans son institut.",
      ),
      lines: [
        {
          label: "Preuve",
          text: "« Je l'utilise dans mon institut : mes clientes n'aiment pas les crèmes qui collent. » Leïla, esthéticienne.",
        },
      ],
      dont: {
        text: "Un acteur en blouse blanche qui dit « Recommandé par les dermatologues ».",
        why: "Faux expert et caution médicale inventée : c'est trompeur, et à proscrire pour un cosmétique.",
      },
    },
    risk: "high",
    whenToUse: ["Recommandation réelle, autorisée et vérifiable."],
    avoidWhen: [
      "Faux expert, blouse blanche sans qualification réelle.",
      "Allégation de santé portée par un « médecin » : à proscrire.",
    ],
    requires: [
      { kind: "topic_known", topics: ["proof"] },
      { kind: "confirmed_fact", fact: "expert_endorsement" },
    ],
    guardrails: ["L'expert, sa qualification et son accord sont réels."],
    origin: INFLUENCE,
    ...DRAFT,
  },
  {
    id: "lever.reciprocity",
    kind: "lever",
    label: "Réciprocité",
    summary: "Donner d'abord (conseil, échantillon, cadeau réel) crée l'envie de rendre.",
    explanation:
      "Donner d'abord quelque chose d'utile (un conseil, un échantillon, un vrai cadeau) : on a ensuite naturellement envie de rendre la pareille.",
    example: {
      brief: nourBrief(
        "Conseil d'usage donné par la marque : appliquer après s'être lavé les mains.",
        "Offre confirmée : une mini-crème de 15 ml offerte avec chaque commande.",
      ),
      lines: [
        { label: "Conseil", text: "Astuce : mets ta crème juste après t'être lavé les mains." },
        {
          label: "Cadeau",
          text: "Et une mini-crème de 15 ml offerte avec chaque commande, pour ton sac.",
        },
      ],
      dont: {
        text: "« Cadeau offert ! » alors que son prix est ajouté au total.",
        why: "Un cadeau payé en cachette n'est pas un cadeau : c'est trompeur.",
      },
    },
    risk: "low",
    whenToUse: ["Cadeau ou échantillon réellement offert.", "Contenu de conseil utile."],
    avoidWhen: ["« Cadeau » dont le prix est en réalité inclus et caché."],
    requires: [],
    guardrails: ["Un cadeau annoncé figure dans l'offre du brief."],
    origin: INFLUENCE,
    ...DRAFT,
  },
  {
    id: "lever.commitment",
    kind: "lever",
    label: "Engagement et cohérence",
    summary: "Faire faire un petit pas (question, quiz, essai) rend le suivant plus naturel.",
    explanation:
      "Faire faire un tout petit pas d'abord (répondre à une question, commenter, essayer un petit format). Une fois engagée, la personne va plus facilement plus loin.",
    example: {
      brief: nourBrief("Problème cité par les clients : mains qui tiraillent."),
      lines: [
        {
          label: "Question",
          text: "Tes mains tiraillent plutôt le matin ou le soir ? Réponds en commentaire.",
        },
      ],
      dont: {
        text: "Un « essai gratuit » qui déclenche un abonnement payant caché.",
        why: "Le petit pas devient un piège : c'est déloyal et ça détruit la confiance.",
      },
    },
    risk: "low",
    whenToUse: ["Inviter à commenter, répondre à une question, essayer un format découverte."],
    avoidWhen: ["Petit pas qui piège (abonnement caché)."],
    requires: [],
    guardrails: ["Le petit pas est sans engagement caché."],
    origin: INFLUENCE,
    ...DRAFT,
  },
  {
    id: "lever.liking",
    kind: "lever",
    label: "Sympathie",
    summary: "On achète plus volontiers à quelqu'un qui nous ressemble et qu'on apprécie.",
    explanation:
      "On achète plus volontiers à quelqu'un qui nous ressemble et qu'on trouve sympathique. C'est pour ça que les vidéos filmées par des gens « normaux » au téléphone (UGC) marchent bien.",
    example: {
      brief: nourBrief(
        "Format : vidéo filmée au téléphone par une créatrice proche de la cliente type (maman qui travaille).",
      ),
      lines: [
        {
          label: "Scène",
          text: "Une maman filme sa cuisine après le dîner : « Vaisselle finie, une noisette de Nour, et je reprends mon téléphone, ça ne colle pas. »",
        },
      ],
      dont: {
        text: "Un personnage caricatural pour faire rire (accent moqué, cliché sur une région ou un physique).",
        why: "Les stéréotypes blessent une partie de votre public et abîment la marque.",
      },
    },
    risk: "low",
    whenToUse: ["Créateur ou créatrice proche de la cible, ton naturel (UGC)."],
    avoidWhen: ["Personnage caricatural."],
    requires: [],
    guardrails: ["Pas de stéréotype régional, social ou physique."],
    origin: INFLUENCE,
    ...DRAFT,
  },
  {
    id: "lever.unity",
    kind: "lever",
    label: "Appartenance",
    summary: "« Les gens comme nous » : une identité partagée (ville, communauté, mode de vie).",
    explanation:
      "Jouer sur une identité partagée, « les gens comme nous » : un pays, une communauté, un mode de vie. Ça crée de la proximité, sans jamais opposer un groupe à un autre.",
    example: {
      brief: nourBrief("Fait confirmé par la marque : crème fabriquée en Tunisie."),
      lines: [
        {
          label: "Accroche",
          text: "Fabriquée en Tunisie, pour nos journées bien remplies.",
        },
      ],
      dont: {
        text: "« Pas comme les crèmes des gens de [autre région] ».",
        why: "Opposer des régions ou des groupes blesse et divise : c'est exclu par nos garde-fous.",
      },
    },
    risk: "medium",
    whenToUse: ["Marque locale, communauté réelle autour du produit."],
    avoidWhen: ["Exclusion ou opposition entre groupes."],
    requires: [],
    guardrails: [
      "Jamais d'opposition entre régions, groupes ou communautés.",
      "Respect des interdits culturels du pack de langue.",
    ],
    origin: { author: "Robert Cialdini", work: "Pre-Suasion", year: 2016 },
    ...DRAFT,
  },
  {
    id: "lever.risk_reversal",
    kind: "lever",
    label: "Réduction du risque",
    summary:
      "Lever la peur d'être déçu : garantie, retour possible, ou toute condition réelle qui rassure avant l'achat.",
    explanation:
      "Enlever la peur d'être déçu avant d'acheter : paiement à la livraison, échange, retour possible… Seulement avec des conditions réelles, dites clairement.",
    example: {
      brief: nourBrief(
        "Condition confirmée par la marque : échange sous 7 jours si le tube n'est pas ouvert.",
      ),
      lines: [
        {
          label: "Réassurance",
          text: "Tu paies à la livraison, et si le tube n'est pas ouvert, tu peux l'échanger sous 7 jours.",
        },
      ],
      dont: {
        text: "« Satisfait ou remboursé ! » sans dire les conditions.",
        why: "Une garantie sans conditions claires, ou qui n'existe pas, est trompeuse.",
      },
    },
    risk: "medium",
    whenToUse: ["Garantie ou condition de retour réelle, objection de confiance forte."],
    avoidWhen: ["Garantie inexistante ou conditions cachées."],
    requires: [
      { kind: "topic_known", topics: ["offer", "delivery"] },
      { kind: "confirmed_fact", fact: "real_guarantee" },
    ],
    guardrails: ["Les conditions annoncées sont exactes et complètes."],
    origin: null,
    ...DRAFT,
  },
];
