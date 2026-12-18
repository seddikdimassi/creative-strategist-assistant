import { nourBrief } from "./example.js";
import { DRAFT, type Framework } from "./types.js";

/**
 * Formules de copy. Origine citée seulement quand elle est sûre ; pour les autres, l'origine est
 * incertaine ou disputée et reste `null`.
 */
export const FRAMEWORKS: readonly Framework[] = [
  {
    id: "framework.aida",
    kind: "framework",
    label: "AIDA",
    summary:
      "Attention, Intérêt, Désir, Action : on capte, on retient, on donne envie, on dit quoi faire.",
    explanation:
      "Une pub en quatre temps : on attire le regard, on montre que ça concerne la personne, on lui donne envie avec un bénéfice concret, puis on lui dit exactement quoi faire. C'est la formule la plus simple pour démarrer.",
    example: {
      brief: nourBrief(),
      lines: [
        { label: "Attention", text: "Tes mains tiraillent après la vaisselle ?" },
        {
          label: "Intérêt",
          text: "Tu voudrais une crème, mais tu n'aimes pas celles qui collent.",
        },
        {
          label: "Désir",
          text: "Nour, au beurre de karité : des mains plus douces, et une texture qui ne colle pas.",
        },
        { label: "Action", text: "Commande sur la page, tu paies à la livraison." },
      ],
    },
    steps: [
      {
        key: "attention",
        label: "Attention",
        purpose: "Arrêter le défilement dès la 1re seconde.",
      },
      { key: "interest", label: "Intérêt", purpose: "Montrer que le sujet concerne la personne." },
      { key: "desire", label: "Désir", purpose: "Faire voir le bénéfice concret pour elle." },
      { key: "action", label: "Action", purpose: "Dire clairement quoi faire et comment." },
    ],
    whenToUse: [
      "Formule polyvalente, utile quand on ne sait pas encore quel angle marche.",
      "Prospect qui connaît déjà le type de produit.",
    ],
    avoidWhen: ["Prospect qui ne se sait pas concerné : commencer plutôt par le problème."],
    requires: [],
    guardrails: ["Le « Désir » décrit un bénéfice prouvable, jamais un résultat garanti."],
    origin: {
      author: "Elias St. Elmo Lewis",
      work: "Modèle AIDA (attribution courante)",
      year: 1898,
    },
    ...DRAFT,
  },
  {
    id: "framework.pas",
    kind: "framework",
    label: "PAS",
    summary: "Problème, Agitation, Solution : on nomme le problème, on le rend concret, on résout.",
    explanation:
      "On part d'un problème que la personne vit déjà, on montre ce qu'il lui coûte au quotidien (sans exagérer), puis on présente le produit comme la réponse. Très efficace quand le problème est clair.",
    example: {
      brief: nourBrief("Problème cité par les clients : mains sèches qui tiraillent en hiver."),
      lines: [
        { label: "Problème", text: "Mains sèches qui tiraillent dès que l'hiver arrive ?" },
        {
          label: "Agitation",
          text: "Et tu évites la crème, parce qu'elle colle à tout ce que tu touches.",
        },
        {
          label: "Solution",
          text: "Nour, au beurre de karité : mains plus douces, texture qui ne colle pas. Paiement à la livraison.",
        },
      ],
      dont: {
        text: "« Tes mains abîmées te vieillissent de 10 ans ! »",
        why: "On fait peur, on vise le physique, et le chiffre est inventé : ça culpabilise et c'est trompeur.",
      },
    },
    steps: [
      { key: "problem", label: "Problème", purpose: "Nommer le problème avec les mots du client." },
      {
        key: "agitate",
        label: "Agitation",
        purpose: "Montrer ce que le problème coûte au quotidien, sans dramatiser.",
      },
      { key: "solution", label: "Solution", purpose: "Présenter le produit comme la réponse." },
    ],
    whenToUse: ["Produit qui répond à un problème clair et ressenti."],
    avoidWhen: [
      "Problème de santé ou de maladie : l'agitation devient vite une promesse de guérison.",
      "Sujet intime ou complexant : risque de culpabiliser.",
    ],
    requires: [{ kind: "topic_known", topics: ["problem"] }],
    guardrails: [
      "Ne jamais exagérer le problème ni faire peur.",
      "La solution ne promet ni guérison ni résultat garanti.",
    ],
    origin: null,
    ...DRAFT,
  },
  {
    id: "framework.bab",
    kind: "framework",
    label: "BAB (Avant, Après, Pont)",
    summary:
      "Avant, Après, Pont : la situation actuelle, la situation souhaitée, le produit qui relie.",
    explanation:
      "On montre la situation d'aujourd'hui (avant), celle que la personne souhaite (après), puis le produit comme le pont entre les deux. L'« après » doit rester crédible.",
    example: {
      brief: nourBrief("Problème cité par les clients : mains sèches, crèmes qui collent."),
      lines: [
        {
          label: "Avant",
          text: "Chaque soir, des mains sèches, et une crème qui colle au téléphone.",
        },
        {
          label: "Après",
          text: "Des mains plus douces, et rien qui colle quand tu reprends ton téléphone.",
        },
        { label: "Pont", text: "Entre les deux : Nour, au beurre de karité." },
      ],
      dont: {
        text: "Photos avant/après retouchées, ou « Résultat garanti en 3 jours ».",
        why: "Sans preuve autorisée, un avant/après et un délai garanti sont des promesses trompeuses.",
      },
    },
    steps: [
      { key: "before", label: "Avant", purpose: "La situation actuelle, telle que vécue." },
      { key: "after", label: "Après", purpose: "La situation souhaitée, crédible." },
      { key: "bridge", label: "Pont", purpose: "Le produit comme passage de l'un à l'autre." },
    ],
    whenToUse: ["Bénéfice visible ou facile à imaginer."],
    avoidWhen: ["Aucune preuve du résultat : l'« Après » devient une promesse non fondée."],
    requires: [{ kind: "topic_known", topics: ["problem"] }],
    guardrails: [
      "Pas d'images avant/après sans preuve autorisée.",
      "L'« Après » reste réaliste et non chiffré sans preuve.",
    ],
    origin: null,
    ...DRAFT,
  },
  {
    id: "framework.fab",
    kind: "framework",
    label: "FAB (Caractéristique, Avantage, Bénéfice)",
    summary:
      "Caractéristique, Avantage, Bénéfice : ce que le produit a, ce que ça permet, ce que ça change pour la personne.",
    explanation:
      "On part d'un élément réel du produit (caractéristique), on dit ce qu'il permet (avantage), puis ce que ça change concrètement pour la personne (bénéfice). Idéal pour expliquer une composition.",
    example: {
      brief: nourBrief(),
      lines: [
        { label: "Caractéristique", text: "Une texture non grasse, au beurre de karité." },
        { label: "Avantage", text: "Elle ne laisse pas de film collant sur la peau." },
        {
          label: "Bénéfice",
          text: "Tu mets ta crème et tu continues ta journée : cuisine, téléphone, travail.",
        },
      ],
    },
    steps: [
      { key: "feature", label: "Caractéristique", purpose: "Un élément réel du produit." },
      { key: "advantage", label: "Avantage", purpose: "Ce que cet élément permet." },
      { key: "benefit", label: "Bénéfice", purpose: "Ce que ça change pour la personne." },
    ],
    whenToUse: ["Produit avec une composition ou une différence concrète à expliquer."],
    avoidWhen: ["Caractéristiques inconnues ou non confirmées."],
    requires: [{ kind: "topic_known", topics: ["ingredients", "differentiation"] }],
    guardrails: ["N'utiliser que des caractéristiques confirmées (composition, dosages)."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "framework.4p",
    kind: "framework",
    label: "4P (Promesse, Image, Preuve, Poussée)",
    summary:
      "Promesse, Image, Preuve, Poussée : on promet, on fait visualiser, on prouve, on pousse à agir.",
    explanation:
      "On fait une promesse simple, on aide la personne à s'imaginer avec le bénéfice, on apporte une preuve réelle, puis on l'invite à agir. Ne marche que si vous avez une vraie preuve (avis, démonstration).",
    example: {
      brief: nourBrief("Preuve : 120 avis vérifiés sur la boutique, note moyenne 4,6/5."),
      lines: [
        { label: "Promesse", text: "Des mains plus douces, sans effet gras." },
        {
          label: "Image",
          text: "Tu passes la crème, et tu reprends ton téléphone sans laisser de traces.",
        },
        { label: "Preuve", text: "4,6/5 sur 120 avis vérifiés de nos clients." },
        { label: "Poussée", text: "Commande aujourd'hui, tu paies à la livraison." },
      ],
      dont: {
        text: "« Des milliers de clientes satisfaites ! » sans chiffre réel.",
        why: "Une preuve inventée ou gonflée est une tromperie : on cite le chiffre exact.",
      },
    },
    steps: [
      { key: "promise", label: "Promesse", purpose: "Un bénéfice clair, sans exagération." },
      { key: "picture", label: "Image", purpose: "Faire visualiser la personne avec le bénéfice." },
      { key: "proof", label: "Preuve", purpose: "Montrer une preuve réelle." },
      {
        key: "push",
        label: "Poussée",
        purpose: "Inviter à agir maintenant, sans pression mensongère.",
      },
    ],
    whenToUse: ["Le client dispose d'une preuve réelle (avis, test, démonstration)."],
    avoidWhen: ["Aucune preuve disponible."],
    requires: [{ kind: "topic_known", topics: ["proof"] }],
    guardrails: ["La preuve est réelle et montrable ; jamais d'avis ou de chiffre inventé."],
    origin: null,
    ...DRAFT,
  },
  {
    id: "framework.pastor",
    kind: "framework",
    label: "PASTOR",
    summary:
      "Problème, Amplification, Histoire, Transformation, Offre, Réponse : une version longue et narrative de PAS.",
    explanation:
      "Une version longue de PAS qui raconte une histoire : le problème, ce qu'il coûte, l'histoire d'une vraie cliente, ce qui a changé pour elle, l'offre, puis ce qu'il faut faire. Pour les vidéos témoignage.",
    example: {
      brief: nourBrief(
        "Témoignage autorisé de Sana (personne fictive) : ménage tous les jours, mains sèches, a découvert Nour par sa sœur, trouve ses mains plus douces.",
        "Offre confirmée : 2 tubes achetés = 1 offert, jusqu'au 31 mars.",
      ),
      lines: [
        {
          label: "Problème",
          text: "Avec le ménage tous les jours, mes mains étaient toujours sèches.",
        },
        { label: "Amplification", text: "Je n'osais plus mettre de crème : ça collait à tout." },
        { label: "Histoire", text: "Ma sœur m'a passé son tube de Nour." },
        {
          label: "Transformation",
          text: "Aujourd'hui, mes mains sont plus douces, et la crème ne colle pas.",
        },
        { label: "Offre", text: "Jusqu'au 31 mars : 2 tubes achetés, le 3e offert." },
        { label: "Réponse", text: "Commande sur la page, paiement à la livraison." },
      ],
      dont: {
        text: "Un témoignage écrit par la marque et joué comme s'il était spontané.",
        why: "Une histoire inventée présentée comme vraie trompe le client ; une mise en scène doit être annoncée.",
      },
    },
    steps: [
      { key: "problem", label: "Problème", purpose: "Nommer le problème." },
      {
        key: "amplify",
        label: "Amplification",
        purpose: "Montrer ce qu'il coûte, sans dramatiser.",
      },
      { key: "story", label: "Histoire", purpose: "Le récit d'une personne qui l'a vécu." },
      { key: "transformation", label: "Transformation", purpose: "Ce qui a changé, avec preuve." },
      { key: "offer", label: "Offre", purpose: "L'offre réelle." },
      { key: "response", label: "Réponse", purpose: "Ce qu'il faut faire maintenant." },
    ],
    whenToUse: ["Format long (témoignage, UGC) avec une vraie histoire de client."],
    avoidWhen: ["Vidéo très courte : trop d'étapes.", "Aucun témoignage réel."],
    requires: [
      { kind: "topic_known", topics: ["problem"] },
      { kind: "topic_known", topics: ["proof"] },
      { kind: "topic_known", topics: ["offer"] },
    ],
    guardrails: [
      "L'histoire est réelle et autorisée, ou présentée clairement comme une mise en scène.",
      "La transformation n'est ni garantie ni chiffrée sans preuve.",
    ],
    origin: null,
    ...DRAFT,
  },
  {
    id: "framework.hook_story_offer",
    kind: "framework",
    label: "Accroche, Histoire, Offre",
    summary: "Une accroche qui arrête, une courte histoire qui crée le lien, une offre claire.",
    explanation:
      "Trois temps pour les vidéos courtes : une première phrase qui arrête le défilement, une petite histoire qui crée le lien, puis l'offre claire avec le prix.",
    example: {
      brief: nourBrief(
        "Prix affiché sur la page : 29 DT.",
        "Offre confirmée : 2 tubes achetés = 1 offert, jusqu'au 31 mars.",
      ),
      lines: [
        {
          label: "Accroche",
          text: "Le seul moment où je pense à mes mains, c'est quand elles tiraillent.",
        },
        {
          label: "Histoire",
          text: "Alors j'ai posé un tube de Nour à côté de l'évier : une noisette après la vaisselle, et ça ne colle pas.",
        },
        {
          label: "Offre",
          text: "29 DT le tube, et jusqu'au 31 mars : 2 achetés, le 3e offert. Paiement à la livraison.",
        },
      ],
    },
    steps: [
      { key: "hook", label: "Accroche", purpose: "Arrêter le défilement." },
      { key: "story", label: "Histoire", purpose: "Créer le lien et la confiance." },
      { key: "offer", label: "Offre", purpose: "L'offre réelle et l'action." },
    ],
    whenToUse: ["Formats courts (Reels, Stories) avec une offre claire."],
    avoidWhen: ["Pas d'offre définie."],
    requires: [{ kind: "topic_known", topics: ["offer", "price"] }],
    guardrails: ["L'offre citée est celle du brief, sans promotion inventée."],
    origin: null,
    ...DRAFT,
  },
];
