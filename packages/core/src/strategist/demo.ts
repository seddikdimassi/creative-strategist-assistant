import type { Audacity, KnowledgeCards, HookTone } from "./types.js";

/**
 * Données de démonstration du prototype (phase 1). Un seul exemple : Nour Éclat Net.
 *
 * PRODUIT FICTIF : la marque, le produit, sa « page » et son adresse (domaine réservé `.example`)
 * sont inventés pour la démonstration. Ils ne décrivent aucun produit réel.
 *
 * Règle : les FAITS sont ceux que cette page fictive affiche (nom, marque, format, prix,
 * disponibilité, image). Les phrases de la page qui promettent un effet sont des PROMESSES
 * (« Risque à vérifier »), jamais reprises comme vraies. Tout le reste (terrains, angles, hooks)
 * est une proposition de travail rédigée pour le prototype : des hypothèses, à tester.
 */

export interface DemoProduct {
  readonly id: string;
  readonly name: string;
  /** Nom court utilisé dans la conversation. */
  readonly shortName: string;
  readonly kind: string;
  readonly brand: string;
  readonly format: string;
  readonly price: { readonly amount: number; readonly currency: string };
  readonly availability: string;
  readonly url: string;
  readonly image: string;
  /** Date de lecture de la page (ISO 8601). */
  readonly observedAt: string;
  /** Extraits de la page qui promettent un effet ou une qualité : à prouver avant usage. */
  readonly pageClaims: readonly string[];
  /** Ingrédients cités dans le texte de la page (la liste complète n'y figure pas). */
  readonly citedIngredients: readonly string[];
  /** Ce que la page ne dit pas. */
  readonly unknown: readonly string[];
}

export const DEMO_SERUM: DemoProduct = {
  id: "nour-eclat-net",
  name: "Nour | Sérum purifiant et exfoliant 30 ml Éclat Net",
  shortName: "Éclat Net",
  kind: "sérum purifiant et exfoliant",
  brand: "Nour (marque fictive)",
  format: "30 ml",
  price: { amount: 79, currency: "TND" },
  availability: "En stock",
  url: "https://nour.example/products/serum-purifiant-et-exfoliant-30-ml-eclat-net",
  image: "https://nour.example/images/serum-eclat-net.png",
  observedAt: "2026-12-06T23:10:22.915Z",
  pageClaims: [
    "« Un teint plus net, sans attendre »",
    "« Des pores moins visibles, une peau plus douce »",
    "« Moins de marques post-acné »",
    "« Pas de silicones, pas de perturbateurs, pas d'allergènes »",
    "« Formulé par des experts […] des docteurs »",
    "« Hautement concentré »",
  ],
  citedIngredients: ["acide salicylique", "zinc", "niacinamide"],
  unknown: [
    "Liste complète des ingrédients",
    "Mode d'emploi",
    "Livraison",
    "Prix barré ou remise",
    "Questions fréquentes",
  ],
};

const DEMO_PRODUCTS: readonly DemoProduct[] = [DEMO_SERUM];

export function demoProduct(id: string): DemoProduct {
  return DEMO_PRODUCTS.find((product) => product.id === id) ?? DEMO_SERUM;
}

/** « 79 TND ». */
export function priceText(product: DemoProduct): string {
  return `${product.price.amount} ${product.price.currency}`;
}

/** Ce que l'assistant comprend en ne lisant que la page, avant toute question. */
export function initialCards(product: DemoProduct): KnowledgeCards {
  const unknown = { status: "unknown", text: null, note: null } as const;
  return {
    audience: unknown,
    situation: unknown,
    problem: {
      status: "deduced",
      text: "Imperfections, pores visibles, marques après l'acné.",
      note: "Déduit des promesses de la page, pas de ce que disent tes clientes.",
    },
    desire: unknown,
    objection: unknown,
    differentiation: {
      status: "risk",
      text: "La page avance : sans silicones ni allergènes, formulé par des docteurs, hautement concentré.",
      note: "Ce sont des affirmations de la page. À prouver avant de les reprendre en pub.",
    },
    proof: unknown,
    risk: {
      status: "risk",
      text: `La page promet des résultats (${product.pageClaims[2] ?? ""}, ${product.pageClaims[1] ?? ""}).`,
      note: "Je ne reprends aucune promesse de résultat sans preuve.",
    },
  };
}

// --- Battlefields -------------------------------------------------------------------------------

export type Level = "Faible" | "Moyen" | "Élevé";
export type Difficulty = "Facile" | "Moyenne" | "Élevée";

/** Un terrain = une situation d'achat, dite avec les mots de la cliente. */
export interface Battlefield {
  readonly id: string;
  readonly title: string;
  /** Un mot pour le désigner dans une phrase. */
  readonly short: string;
  readonly tension: string;
  readonly proof: string;
  readonly difficulty: Difficulty;
  readonly claimRisk: Level;
  readonly interest: string;
  /** Ce qui peut faire échouer ce terrain : la réponse à « Challenge ce choix ». */
  readonly weakness: string;
  /** La tension dite à voix haute, pour le script (2 à 6 s). */
  readonly voice: string;
}

export const BATTLEFIELDS: readonly Battlefield[] = [
  {
    id: "trust",
    title: "Je n'arrive pas à faire confiance aux promesses skincare",
    short: "la confiance",
    tension: "Peur de payer encore une fois pour une promesse exagérée.",
    proof: "Le produit, son packaging, le prix et le format affichés sur la page.",
    difficulty: "Facile",
    claimRisk: "Faible",
    interest: "Ne demande aucune preuve de résultat : tu peux tourner dès cette semaine.",
    weakness:
      "C'est le terrain le plus sûr, pas le plus désirable : la transparence rassure, mais ne fait pas rêver. Si le hook n'arrête personne, il faudra monter en audace.",
    voice: "Tu as déjà payé pour des promesses. Tu n'as plus envie d'y croire.",
  },
  {
    id: "simplify",
    title: "J'ai essayé trop de produits et je veux simplifier",
    short: "la simplicité",
    tension: "Fatigue des routines trop longues, peur d'ajouter un produit de plus à l'étagère.",
    proof: "Le geste filmé en vrai. Le mode d'emploi exact est absent de la page.",
    difficulty: "Facile",
    claimRisk: "Faible",
    interest: "Une scène où l'on se reconnaît vite, sans promesse à tenir.",
    weakness:
      "Simplifier ne dit pas pourquoi ce sérum plutôt qu'un autre : sans raison de le choisir, la personne simplifie… sans toi.",
    voice: "Trop de produits, trop d'étapes. Et tu ne sais plus ce qui sert à quoi.",
  },
  {
    id: "marks",
    title: "Je veux traiter l'apparence des marques après l'acné",
    short: "les marques",
    tension: "Envie d'un résultat visible, et méfiance après des produits qui n'ont rien changé.",
    proof:
      "Aucune preuve vérifiée. La page le promet (« moins de marques post-acné ») : c'est une promesse.",
    difficulty: "Élevée",
    claimRisk: "Élevé",
    interest: "Le désir est fort, mais il exige une preuve que tu n'as pas encore.",
    weakness:
      "Sans preuve, chaque phrase sur les marques est un risque : pub refusée, ou cliente déçue.",
    voice: "Les marques sont toujours là. Et chaque produit promet de les faire partir.",
  },
  {
    id: "value",
    title: "Je veux comprendre ce que je reçois pour mon argent",
    short: "le prix",
    tension: "79 TND : qu'est-ce que j'ai vraiment pour ce prix, et pour combien de temps ?",
    proof:
      "Le prix (79 TND) et le format (30 ml) sont observés sur la page. La durée d'un flacon est inconnue.",
    difficulty: "Facile",
    claimRisk: "Faible",
    interest: "Lève l'objection du prix avec des faits déjà affichés.",
    weakness:
      "Parler du prix en premier attire ceux qui comparent : si un concurrent est moins cher, tu perds sur ce terrain.",
    voice: "79 dinars. Avant de payer, tu veux savoir ce que tu reçois vraiment.",
  },
];

export function battlefield(id: string | null): Battlefield | null {
  return BATTLEFIELDS.find((item) => item.id === id) ?? null;
}

// --- Angles -------------------------------------------------------------------------------------

/**
 * Ce qu'il faut avoir pour tourner l'angle :
 *  - `none`     : rien d'autre que le produit et ce que la page affiche ;
 *  - `external` : une preuve à réunir d'abord (témoignage avec accord, mesure, intervenant…).
 */
export type ProofNeed = "none" | "external";

export interface AngleCard {
  readonly id: string;
  readonly battlefieldId: string;
  readonly audacity: Audacity;
  readonly name: string;
  /** Un ou deux mots, pour le titre de la Creative Battle. */
  readonly short: string;
  readonly strategy: string;
  readonly whyNow: string;
  readonly proofNeeded: string;
  readonly proofNeed: ProofNeed;
  /** Coût de production estimé, en mots : aucun montant inventé. */
  readonly production: string;
  readonly learns: string;
  /** Promesse autorisée, puis une autre formulation dans le même cadre. */
  readonly promise: readonly [string, string];
  /** Le corps de la pub, en français. */
  readonly body: string;
  readonly hooks: Readonly<Record<HookTone, string>>;
  readonly film: readonly [string, string, string];
  /** Pourquoi ça peut marcher : une hypothèse, pas une prévision. */
  readonly why: string;
  readonly avoid: readonly string[];
}

export const ANGLES: readonly AngleCard[] = [
  // --- Terrain : la confiance ---
  {
    id: "trust.transparency",
    battlefieldId: "trust",
    audacity: 1,
    name: "La transparence d'abord",
    short: "Transparence",
    strategy:
      "On ne promet rien : on montre le produit, ce que la marque annonce dedans et ce que 79 TND incluent.",
    whyNow: "Tu n'as pas de preuve de résultat aujourd'hui : cet angle n'en demande aucune.",
    proofNeeded: "Le produit en main, son packaging, le prix affiché.",
    proofNeed: "none",
    production: "Faible · téléphone, une prise, lumière du jour",
    learns: "Si la transparence seule suffit à arrêter le scroll et à faire cliquer.",
    promise: [
      "Tu vois exactement ce que tu achètes : le produit, son usage et ce que le prix inclut.",
      "Pas de promesse : le produit montré tel qu'il est, avec son prix.",
    ],
    body: "Pas de filtre, pas de promesse. Voici le sérum, ce que la marque annonce dedans et ce qu'il coûte. À toi de juger.",
    hooks: {
      simple:
        "Je ne vais pas te promettre une peau parfaite. Je vais te montrer ce que tu achètes.",
      direct: "79 dinars. Voilà exactement ce qu'il y a dans le flacon.",
      funny: "Encore un sérum « qui change tout » ? Non. Celui-ci, on te le montre, c'est tout.",
      premium: "Un sérum qui n'a rien à cacher commence par tout montrer.",
    },
    film: [
      "Le flacon posé, étiquette lisible, sans retouche",
      "Une goutte sur le dos de la main : la texture en gros plan",
      "Le prix et le format à l'écran : 79 TND · 30 ml",
    ],
    why: "Une personne déçue par les promesses écoute plus volontiers quelqu'un qui n'en fait pas.",
    avoid: [],
  },
  {
    id: "trust.skeptic",
    battlefieldId: "trust",
    audacity: 2,
    name: "Le sceptique raconte",
    short: "Témoignage",
    strategy:
      "Une personne qui n'y croyait plus explique pourquoi elle a quand même essayé, sans parler de résultat.",
    whyNow: "Parler de la méfiance, c'est partir de là où se trouve la personne déçue.",
    proofNeeded:
      "Un témoignage vrai, avec accord écrit. Sans lui, on tourne la version « fondateur face caméra ».",
    proofNeed: "external",
    production: "Faible à moyenne · face caméra au téléphone",
    learns: "Si la méfiance est un meilleur point d'entrée que le produit.",
    promise: [
      "Un avis honnête sur l'expérience d'usage, sans résultat promis.",
      "Ce que ça fait de l'utiliser, raconté sans exagérer.",
    ],
    body: "J'en avais assez des promesses. J'ai regardé ce qu'il y avait dedans, le prix, et j'ai essayé. Voilà ce que j'en pense, sans filtre.",
    hooks: {
      simple: "J'avais arrêté de croire les pubs de sérums.",
      direct: "Tu ne crois plus les promesses skincare ? Moi non plus.",
      funny: "Mon tiroir est un cimetière de sérums « révolutionnaires ».",
      premium: "La confiance ne se promet pas. Elle se gagne, flacon en main.",
    },
    film: [
      "Face caméra, lumière naturelle, sans mise en scène",
      "Le tiroir ou l'étagère des produits abandonnés (marques masquées)",
      "Le flacon en main, lecture de l'étiquette à voix haute",
    ],
    why: "On croit plus facilement quelqu'un qui partage notre méfiance qu'une marque qui se vante.",
    avoid: ["Faire dire à la personne un résultat qu'elle n'a pas constaté"],
  },
  {
    id: "trust.label",
    battlefieldId: "trust",
    audacity: 3,
    name: "Lis l'étiquette avec moi",
    short: "Le tri",
    strategy:
      "On relit la page produit à voix haute et on trie : ce qui est vérifiable, ce qui reste une promesse.",
    whyNow:
      "La page promet beaucoup : faire le tri devant la caméra retourne cette faiblesse en preuve d'honnêteté.",
    proofNeeded:
      "L'étiquette du flacon (liste d'ingrédients inconnue pour l'instant) et le prix affiché.",
    proofNeed: "external",
    production: "Moyenne · écran et face caméra, un peu de montage",
    learns: "Si une marque qui trie elle-même ses promesses gagne en crédibilité.",
    promise: [
      "On te dit ce qui est vérifiable et ce qui ne l'est pas encore.",
      "Le tri honnête entre ce qu'on peut prouver et ce qu'on espère.",
    ],
    body: "On a relu notre propre page produit. Voici ce qu'on peut te prouver aujourd'hui, et ce qu'on ne te promettra pas.",
    hooks: {
      simple: "On a relu notre page produit. Tout n'est pas prouvé, et on va te dire quoi.",
      direct: "Ce qu'on peut prouver sur ce sérum. Et ce qu'on ne peut pas.",
      funny: "Notre page dit « arme fatale ». Calmons-nous : voilà ce qui est vrai.",
      premium: "L'honnêteté, ligne par ligne.",
    },
    film: [
      "Capture de la page produit, phrases surlignées en direct",
      "L'étiquette du flacon filmée de près",
      "Face caméra : « ça, on le prouve ; ça, pas encore »",
    ],
    why: "Une marque qui se corrige elle-même surprend, et la surprise rend crédible.",
    avoid: ["Reprendre une promesse de la page sans dire qu'elle n'est pas prouvée"],
  },
  {
    id: "trust.refusal",
    battlefieldId: "trust",
    audacity: 4,
    name: "La pub qui refuse de vendre",
    short: "Contre-pied",
    strategy:
      "Une pub qui déconseille d'acheter si tu attends un résultat rapide : elle trie l'audience et prend le contre-pied de la catégorie.",
    whyNow: "Mode Go Wild : on teste si le contre-pied arrête plus que la promesse.",
    proofNeeded: "Aucune preuve de résultat. Il faut assumer le ton jusqu'au bout.",
    proofNeed: "none",
    production: "Faible · texte à l'écran et flacon, une prise",
    learns: "Si refuser de promettre attire plus que promettre.",
    promise: [
      "On ne te promet rien d'autre que ce que tu vois : un sérum, son prix, son usage.",
      "Aucune promesse, juste le produit et son prix.",
    ],
    body: "Si tu cherches une peau neuve pour demain, passe ton chemin. Si tu veux savoir ce que tu mets sur ta peau, reste.",
    hooks: {
      simple: "N'achète pas ce sérum si tu veux une peau neuve demain.",
      direct: "N'achète pas ce sérum. Pas avant d'avoir vu ça.",
      funny: "Ce sérum ne changera pas ta vie. Ta salle de bain, un peu.",
      premium: "Nous préférons perdre une vente que faire une promesse.",
    },
    film: [
      "Fond uni, texte plein écran : « N'achète pas ce sérum. »",
      "Le flacon entre dans le cadre, lentement",
      "Face caméra, une phrase : pour qui il est, pour qui il n'est pas",
    ],
    why: "Dans une catégorie qui promet tout, celui qui ne promet rien se remarque.",
    avoid: ["Dénigrer d'autres marques"],
  },

  // --- Terrain : la simplicité ---
  {
    id: "simplify.gesture",
    battlefieldId: "simplify",
    audacity: 1,
    name: "Un geste, pas une routine",
    short: "Le geste",
    strategy: "On montre un seul geste, du flacon à la peau, sans parler de résultat.",
    whyNow: "Facile à tourner au téléphone, et aucune preuve à fournir.",
    proofNeeded:
      "Le geste filmé en vrai. Le mode d'emploi exact reste à confirmer (absent de la page).",
    proofNeed: "none",
    production: "Faible · téléphone, salle de bain",
    learns: "Si la simplicité du geste suffit à donner envie.",
    promise: [
      "Un seul geste à ajouter, montré en entier.",
      "Tu vois le geste complet, du flacon à la peau.",
    ],
    body: "Pas dix étapes. Un flacon et un geste : c'est tout ce qu'on te montre.",
    hooks: {
      simple: "Ta routine a trop d'étapes ? Regarde celle-ci.",
      direct: "Un flacon. Un geste. C'est toute la vidéo.",
      funny: "Ma routine avait plus d'étapes que ma recette de couscous.",
      premium: "La simplicité est un luxe. Voici le geste.",
    },
    film: [
      "L'étagère encombrée de produits (marques masquées)",
      "La main prend un seul flacon",
      "Le geste complet, sans coupe",
    ],
    why: "Quand on est fatigué de sa routine, voir un geste court donne envie avant toute explication.",
    avoid: ["Annoncer une dose ou une fréquence d'usage non confirmée"],
  },
  {
    id: "simplify.sorting",
    battlefieldId: "simplify",
    audacity: 2,
    name: "Le grand tri",
    short: "Le tri",
    strategy:
      "On vide l'étagère devant la caméra et on ne garde que ce qu'on utilise vraiment. Le sérum fait partie de ce qui reste.",
    whyNow: "La personne se reconnaît dans l'étagère pleine avant même de voir le produit.",
    proofNeeded: "Aucune preuve de résultat. Des produits sans marque visible à l'écran.",
    proofNeed: "none",
    production: "Faible · téléphone, une vraie étagère",
    learns: "Si la scène du tri arrête mieux que le produit seul.",
    promise: [
      "Moins de produits, une routine plus courte.",
      "Une routine plus courte, plus facile à suivre.",
    ],
    body: "On a tous une étagère de produits entamés. On a fait le tri. Voici ce qu'on a gardé, et pourquoi.",
    hooks: {
      simple: "Combien de produits entamés dans ta salle de bain ?",
      direct: "Vide ton étagère. Garde ce que tu utilises vraiment.",
      funny: "Mes produits entamés pourraient ouvrir une parfumerie.",
      premium: "Moins, mais mieux choisi.",
    },
    film: [
      "Étagère pleine, plan large",
      "Les produits retirés un à un (marques masquées)",
      "Le flacon reste seul sur l'étagère",
    ],
    why: "Le tri est une scène familière : on regarde pour voir ce qui reste à la fin.",
    avoid: ["Montrer ou citer d'autres marques"],
  },
  {
    id: "simplify.timer",
    battlefieldId: "simplify",
    audacity: 3,
    name: "La routine chronométrée",
    short: "Le chrono",
    strategy: "On chronomètre le geste à l'écran : la preuve est le temps, pas le résultat.",
    whyNow: "Le temps se filme et se vérifie, contrairement à un résultat sur la peau.",
    proofNeeded: "Un chrono réel, filmé sans coupe.",
    proofNeed: "none",
    production: "Faible · téléphone et chrono à l'écran",
    learns: "Si le gain de temps déclenche plus que le soin lui-même.",
    promise: [
      "Le temps du geste, chronométré devant toi.",
      "Un geste dont tu vois la durée réelle.",
    ],
    body: "On a lancé le chrono. Voilà le temps que ça prend, en vrai, sans montage.",
    hooks: {
      simple: "On a chronométré ce geste. Regarde.",
      direct: "Chrono lancé. Routine terminée avant la fin de cette vidéo.",
      funny: "Plus rapide que de choisir un filtre.",
      premium: "Ton temps est précieux. Ce geste le respecte.",
    },
    film: [
      "Le chrono démarre, plein écran",
      "Le geste complet, plan fixe, sans coupe",
      "Le chrono s'arrête : le temps réel s'affiche",
    ],
    why: "Un chiffre filmé en direct se croit plus facilement qu'une promesse.",
    avoid: ["Afficher un temps qui n'a pas été réellement chronométré"],
  },
  {
    id: "simplify.breakup",
    battlefieldId: "simplify",
    audacity: 4,
    name: "Lettre de rupture à ma routine",
    short: "La rupture",
    strategy: "Une lettre de rupture lue face caméra, adressée à l'ancienne routine trop longue.",
    whyNow: "Mode Go Wild : l'humour d'abord, le produit à la fin.",
    proofNeeded: "Aucune. Il faut un vrai sens du jeu face caméra.",
    proofNeed: "none",
    production: "Moyenne · jeu face caméra, deux ou trois prises",
    learns: "Si l'humour fait regarder jusqu'au produit.",
    promise: [
      "Une routine plus simple, racontée avec humour.",
      "Moins d'étapes, plus de légèreté.",
    ],
    body: "Chère routine, ce n'est pas toi, c'est moi. Enfin si, c'est toi : tu es trop longue.",
    hooks: {
      simple: "Chère routine en dix étapes : il faut qu'on parle.",
      direct: "Je quitte ma routine. Voici pourquoi.",
      funny: "Chère routine, ce n'est pas moi, c'est toi.",
      premium: "Certaines ruptures font du bien.",
    },
    film: [
      "Face caméra, lettre en main, ton très sérieux",
      "Les produits de l'ancienne routine rangés dans un carton (marques masquées)",
      "Le flacon posé seul, dernier plan",
    ],
    why: "Une forme inattendue fait rester ; le produit arrive quand l'attention est déjà là.",
    avoid: ["Se moquer d'autres marques"],
  },

  // --- Terrain : les marques ---
  {
    id: "marks.talk",
    battlefieldId: "marks",
    audacity: 1,
    name: "On parle du complexe",
    short: "Le vécu",
    strategy:
      "On parle de ce que ça fait de vivre avec des marques, et on présente le sérum comme un soin, sans promettre d'effet.",
    whyNow: "Tu n'as pas de preuve de résultat : on reste sur le vécu, qui n'en demande pas.",
    proofNeeded: "Aucune preuve de résultat. La formulation « pensé pour » doit être validée.",
    proofNeed: "none",
    production: "Faible · face caméra",
    learns: "Si le sujet des marques attire sans promesse d'effet.",
    promise: [
      "Un soin que la marque destine à ce sujet. Aucun résultat promis.",
      "La marque le destine à ce sujet ; on ne promet aucun effet.",
    ],
    body: "Les marques, on n'en parle jamais sans promettre l'impossible. Ici, on en parle simplement, et on te montre le soin.",
    hooks: {
      simple: "Les marques après l'acné : on en parle sans rien te promettre.",
      direct: "Personne ne peut te promettre d'effacer tes marques. Nous non plus.",
      funny: "Non, ce sérum n'est pas une gomme magique.",
      premium: "Parler des marques avec respect, sans promesse.",
    },
    film: [
      "Face caméra, peau sans filtre, lumière douce",
      "Le flacon en main",
      "Texte à l'écran : « Aucun résultat promis »",
    ],
    why: "Sur un sujet sensible, la retenue se remarque plus que la surenchère.",
    avoid: ["Dire que le sérum réduit, efface ou traite les marques"],
  },
  {
    id: "marks.diary",
    battlefieldId: "marks",
    audacity: 2,
    name: "Le journal sans filtre",
    short: "Le journal",
    strategy:
      "Une vraie personne tient un journal vidéo de son usage, semaine après semaine, sans conclusion imposée.",
    whyNow:
      "C'est la seule façon honnête de parler de résultat : montrer, dater, ne rien conclure à la place du spectateur.",
    proofNeeded:
      "Une personne volontaire, des vidéos datées, son accord écrit. Plusieurs semaines de tournage.",
    proofNeed: "external",
    production: "Élevée · suivi sur plusieurs semaines",
    learns: "Si un suivi réel, même sans promesse, retient l'attention.",
    promise: [
      "Un suivi réel, daté, sans retouche ni conclusion imposée.",
      "Tu vois le suivi tel quel, tu te fais ton avis.",
    ],
    body: "Pas de photo retouchée. Un journal, filmé semaine après semaine. Tu regardes, tu juges.",
    hooks: {
      simple: "J'ai filmé ma peau chaque semaine. Sans filtre.",
      direct: "Pas de retouche. Juste un journal, daté.",
      funny: "Mon téléphone connaît mieux ma joue que moi.",
      premium: "Le temps, filmé sans artifice.",
    },
    film: [
      "Même cadrage, même lumière, à chaque prise",
      "La date affichée à l'écran",
      "Le flacon utilisé pendant la prise",
    ],
    why: "Un suivi daté laisse la personne juger elle-même : c'est plus crédible qu'une affirmation.",
    avoid: [
      "Monter les images pour suggérer un résultat",
      "Conclure à la place de la personne filmée",
    ],
  },
  {
    id: "marks.expert",
    battlefieldId: "marks",
    audacity: 3,
    name: "La question à l'expert",
    short: "L'expert",
    strategy:
      "Un professionnel de la peau répond à une question sur les marques, sans vendre. Le sérum n'apparaît qu'à la fin.",
    whyNow: "La page revendique des experts : autant en montrer un vrai, ou renoncer à l'argument.",
    proofNeeded:
      "Un professionnel identifié, d'accord pour être filmé, et la validation de ses propos.",
    proofNeed: "external",
    production: "Élevée · tournage avec un intervenant",
    learns: "Si la parole d'un vrai professionnel convainc mieux que la marque seule.",
    promise: [
      "Une réponse de professionnel, sans promesse de résultat.",
      "L'avis d'un professionnel identifié, rien de plus.",
    ],
    body: "On a posé la question à un professionnel de la peau. Sa réponse, sans coupe.",
    hooks: {
      simple: "On a posé la question que tout le monde se pose sur les marques.",
      direct: "Les marques après l'acné : la réponse d'un professionnel, sans pub.",
      funny: "On a enfin demandé à quelqu'un dont c'est le métier.",
      premium: "La parole à ceux qui savent.",
    },
    film: [
      "L'intervenant face caméra, nom et titre à l'écran",
      "La question affichée en plein écran",
      "Le flacon en fin de vidéo, sans commentaire",
    ],
    why: "Une réponse utile donnée par quelqu'un de légitime crée de la confiance avant de vendre.",
    avoid: ["Faire dire au professionnel que le produit soigne ou corrige"],
  },
  {
    id: "marks.show",
    battlefieldId: "marks",
    audacity: 4,
    name: "Montre tes marques",
    short: "L'acceptation",
    strategy:
      "On retourne le complexe : des personnes montrent leurs marques sans les cacher. Le sérum est un soin, pas une solution.",
    whyNow:
      "Mode Go Wild : on refuse le récit de la peau « réparée » que raconte toute la catégorie.",
    proofNeeded: "Des volontaires et leur accord écrit. Aucune preuve de résultat.",
    proofNeed: "external",
    production: "Moyenne · plusieurs personnes, lumière naturelle",
    learns: "Si l'acceptation attire plus que la promesse de correction.",
    promise: [
      "Un soin pour prendre soin de ta peau telle qu'elle est.",
      "Prendre soin de sa peau, sans chercher à la cacher.",
    ],
    body: "Ta peau a une histoire. On ne te promet pas de l'effacer : on te propose d'en prendre soin.",
    hooks: {
      simple: "Et si on arrêtait de cacher nos marques ?",
      direct: "Voici mes marques. Je ne les cache plus.",
      funny: "Mes marques ont plus de vécu que mon CV.",
      premium: "Une peau qui a vécu mérite un soin, pas un filtre.",
    },
    film: [
      "Portraits serrés, sans filtre ni retouche",
      "Les mains, le flacon, le geste",
      "Regard caméra, sourire, pas de texte",
    ],
    why: "Refuser de cacher ce que les autres promettent d'effacer crée une vraie différence.",
    avoid: ["Suggérer que le soin corrige les marques"],
  },

  // --- Terrain : le prix ---
  {
    id: "value.receipt",
    battlefieldId: "value",
    audacity: 1,
    name: "Ce que tu reçois pour 79 TND",
    short: "Le concret",
    strategy: "On pose le flacon, le format et le prix à l'écran. Rien d'autre.",
    whyNow:
      "Le prix et le format sont affichés sur ta page : ce sont tes preuves les plus solides.",
    proofNeeded: "Le prix (79 TND) et le format (30 ml), observés sur la page.",
    proofNeed: "none",
    production: "Faible · le flacon filmé au téléphone",
    learns: "Si la clarté sur le prix suffit à faire cliquer.",
    promise: [
      "Tu sais ce que tu reçois pour 79 TND : un flacon de 30 ml, montré tel quel.",
      "Le format et le prix, sans surprise : 30 ml, 79 TND.",
    ],
    body: "Un flacon de 30 ml. 79 dinars. Voilà ce que tu reçois, montré tel quel.",
    hooks: {
      simple: "79 dinars : voilà ce que tu reçois.",
      direct: "30 ml. 79 dinars. Rien de caché.",
      funny: "Pour 79 dinars, tu reçois un sérum. Pas une baguette magique.",
      premium: "Le juste prix commence par un prix clair.",
    },
    film: [
      "Le flacon sur fond clair, étiquette lisible",
      "Le prix à l'écran : 79 TND",
      "Le format à l'écran : 30 ml",
    ],
    why: "Un prix dit clairement, dès le début, écarte le doute au lieu de le laisser grandir.",
    avoid: ["Annoncer une livraison, une remise ou une durée d'utilisation non confirmées"],
  },
  {
    id: "value.duration",
    battlefieldId: "value",
    audacity: 2,
    name: "Combien de temps dure un flacon ?",
    short: "La durée",
    strategy:
      "On répond à la question que l'on se pose avant de payer : combien de temps dure un flacon, mesuré en vrai.",
    whyNow: "C'est l'objection de prix la plus concrète, et tu peux la mesurer toi-même.",
    proofNeeded:
      "La durée d'un flacon, mesurée et datée par toi. Inconnue aujourd'hui : à mesurer avant de tourner.",
    proofNeed: "external",
    production: "Faible · téléphone, une fois la mesure faite",
    learns: "Si répondre à la question de la durée débloque l'achat.",
    promise: ["Une durée d'usage mesurée, pas estimée.", "La durée d'un flacon, mesurée en vrai."],
    body: "On a utilisé un flacon jusqu'au bout et on a compté les jours. Voici le compte, sans arrondir.",
    hooks: {
      simple: "Combien de temps dure ce flacon ? On a compté.",
      direct: "Un flacon, utilisé jusqu'au bout. On a compté les jours.",
      funny: "On a vidé un flacon pour la science.",
      premium: "La valeur se mesure. Nous l'avons fait.",
    },
    film: [
      "Le flacon neuf, date à l'écran",
      "Le niveau du flacon, semaine après semaine",
      "Le flacon vide, date à l'écran",
    ],
    why: "Une durée mesurée transforme un prix en coût par jour, plus facile à accepter.",
    avoid: ["Annoncer une durée avant de l'avoir mesurée"],
  },
  {
    id: "value.bill",
    battlefieldId: "value",
    audacity: 3,
    name: "L'addition, ligne par ligne",
    short: "L'addition",
    strategy:
      "On présente le prix comme une addition de restaurant : chaque ligne est vérifiable sur la page.",
    whyNow: "Le format surprend, et chaque ligne s'appuie sur ce qui est affiché.",
    proofNeeded:
      "Uniquement des lignes vérifiables : format, prix, disponibilité. Les ingrédients restent à confirmer avec l'étiquette.",
    proofNeed: "none",
    production: "Moyenne · animation simple ou ticket imprimé",
    learns: "Si un format inattendu rend le prix plus acceptable.",
    promise: [
      "Chaque ligne de l'addition est vérifiable.",
      "Le prix expliqué ligne par ligne, sans ligne inventée.",
    ],
    body: "L'addition, s'il vous plaît. Un sérum, 30 ml, en stock, 79 dinars. Pas de ligne cachée.",
    hooks: {
      simple: "L'addition de ce sérum, ligne par ligne.",
      direct: "Ce que tu paies, ligne par ligne.",
      funny: "L'addition, s'il vous plaît. Sans le pourboire.",
      premium: "Un prix qui se lit comme une carte.",
    },
    film: [
      "Un ticket qui s'imprime, ligne par ligne",
      "Le flacon posé à côté du ticket",
      "Total à l'écran : 79 TND",
    ],
    why: "Détailler un prix donne le sentiment qu'il est justifié, même sans le baisser.",
    avoid: ["Ajouter une ligne qui n'est pas vérifiable sur la page"],
  },
  {
    id: "value.objection",
    battlefieldId: "value",
    audacity: 4,
    name: "« Trop cher ? » On répond",
    short: "L'objection",
    strategy:
      "On affiche l'objection « c'est cher » en plein écran et on y répond face caméra, sans se justifier ni baisser le prix.",
    whyNow: "Mode Go Wild : on va chercher l'objection au lieu de l'éviter.",
    proofNeeded:
      "De vraies objections reçues (commentaires, messages). Sans elles, on formule l'objection nous-mêmes et on le dit.",
    proofNeed: "none",
    production: "Faible · face caméra et texte à l'écran",
    learns: "Si affronter l'objection du prix rassure plus que l'éviter.",
    promise: [
      "Une réponse franche à la question du prix.",
      "Le prix assumé, expliqué sans détour.",
    ],
    body: "« 79 dinars pour 30 ml ? » Oui. Voici ce que tu reçois, et à toi de décider si ça les vaut.",
    hooks: {
      simple: "« 79 dinars, c'est cher. » Parlons-en.",
      direct: "Oui, 79 dinars. Voici pourquoi on ne s'en excuse pas.",
      funny: "« C'est cher » : la phrase préférée de mon portefeuille.",
      premium: "Un prix se défend mieux quand on l'explique.",
    },
    film: [
      "Texte plein écran : « 79 dinars, c'est cher ? »",
      "Face caméra, réponse en une prise",
      "Le flacon et le prix, côte à côte",
    ],
    why: "Dire l'objection à voix haute montre qu'on n'a rien à cacher sur le prix.",
    avoid: ["Inventer des commentaires de clients", "Promettre une remise"],
  },
];

export function angle(id: string | null): AngleCard | null {
  return ANGLES.find((item) => item.id === id) ?? null;
}

/** Mises en scène possibles du produit. Le produit lui-même reste celui de la photo de la page. */
export const STAGINGS: readonly string[] = [
  "Salle de bain, lumière du matin, plan fixe",
  "Table en bois clair près d'une fenêtre, lumière naturelle",
  "Fond uni clair, lumière douce, cadrage serré",
];
