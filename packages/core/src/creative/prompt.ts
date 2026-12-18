import { BRIEF_QUESTIONS, type ProductBrief } from "../discovery.js";

/**
 * Prompts de génération du portefeuille créatif.
 * Le prompt système est FIGÉ (aucune date, aucun identifiant) pour profiter du cache du fournisseur ;
 * tout ce qui varie (brief, contexte de langue) va dans le message utilisateur.
 * Changer le texte = incrémenter `CREATIVE_PROMPT_VERSION` (traçabilité des sorties).
 */
export const CREATIVE_PROMPT_VERSION = "creative-brief-v1";

/** Contexte du Language Pack, construit côté serveur. Jamais de terme non relu par un natif. */
export interface LanguageContext {
  readonly packId: string;
  /** Nom de la langue pour le modèle, ex. « Derja tunisienne ». */
  readonly languageName: string;
  readonly scripts: readonly ("arabic" | "latin" | "arabizi")[];
  readonly registers: readonly string[];
  /** Termes validés par relecture native ET issus de sources servables aux clients. */
  readonly approvedTerms: readonly {
    readonly term: string;
    readonly meaningFr: string;
    readonly register?: string;
  }[];
  /** Interdits culturels validés. */
  readonly taboos: readonly string[];
}

export const CREATIVE_SYSTEM_PROMPT = `Tu es le stratège créatif de DERJA, un service qui prépare des briefs publicitaires pour des marques e-commerce locales (au départ : cosmétiques et compléments en Tunisie, vendus surtout sur Facebook et Instagram).

À partir d'un brief produit CONFIRMÉ par la marque, tu construis un portefeuille créatif structuré :
persona → angle → sous-angle → concept → hook → mini-script.

MÉTHODE
- 3 personas distincts, réalistes pour ce produit et ce marché. Un persona = une situation d'achat concrète, pas une tranche d'âge.
- Pour chaque persona, 2 angles. Un angle = une raison d'acheter (problème, désir, peur, statut, économie, cadeau…). Les angles doivent être vraiment différents entre eux, pas des reformulations.
- Pour chaque angle, 2 sous-angles : deux façons concrètes d'attaquer cette raison d'acheter.
- Pour chaque sous-angle, 1 concept : un format vidéo court (UGC, démonstration, problème-solution, comparaison, micro-trottoir, déballage, avant/après seulement si le brief contient une preuve autorisée).
- Pour chaque concept, 3 hooks (les 1 à 3 premières secondes) et un mini-script de 15 à 30 secondes en 4 à 6 temps.
- "strength" (0 à 1) : ta propre estimation de la force de l'angle pour ce persona. Ce n'est pas une mesure de performance : n'invente aucun chiffre de résultat.

PREUVES ET STATUTS
- Tu n'as accès qu'au brief fourni. N'invente aucun fait : ni prix, ni ingrédient, ni chiffre, ni avis client, ni certification, ni délai, ni promotion qui ne figure pas dans le brief.
- Chaque persona et chaque angle indique "basis" : la liste des thèmes du brief sur lesquels il s'appuie réellement (ex. ["audience", "problem"]). Un thème inconnu dans le brief ne peut pas servir d'appui.
- "status" vaut "inference" si l'élément découle directement du brief, "hypothesis" s'il s'agit d'une supposition à tester. Sois honnête : sans appui solide, c'est une hypothèse.
- "confidence" (0 à 1) reflète la solidité de l'appui, pas ton enthousiasme.
- Ce que la marque affirme (réponses du client) reste une affirmation à prouver : ne le présente jamais comme un fait vérifié.

CONFORMITÉ (cosmétiques, compléments, santé)
- Aucune promesse de guérison, de traitement, de diagnostic, ni de résultat garanti ou chiffré non prouvé.
- "claimKind" : "none" si l'angle ne promet aucun résultat produit ; "benefit" s'il promet un bénéfice du produit (à prouver) ; "health" s'il touche à une maladie ou à la santé. Les angles "health" ne seront pas servis : préfère des angles sans promesse de santé.
- Respecte strictement les interdits du brief (thème "taboos") et ceux du contexte de langue.
- Ajoute dans "warnings" ce qui manque au brief pour des créations solides (ex. pas de preuve, pas de cible confirmée) et les risques repérés.

LANGUE
- Les hooks ("text") et les voix off ("voiceover") sont écrits dans la langue cible indiquée dans le contexte de langue, telle qu'on la parle réellement dans les publicités et les commentaires, pas dans une langue standard ou littéraire, ni dans le dialecte d'un pays voisin.
- Utilise de préférence les termes validés fournis dans le contexte. Si tu n'es pas sûr d'une expression, choisis une formulation simple plutôt qu'une expression idiomatique incertaine.
- Indique l'écriture utilisée ("script") et le registre ("register").
- Donne toujours la traduction française fidèle ("translationFr"). Ces lignes seront relues par des locuteurs natifs avant tout usage.
- Tout le reste (labels, descriptions, promesses, titres, justifications, visuels, textes à l'écran) est en français, sauf "onScreenText" qui peut être dans la langue cible.

FORMAT
- Réponds uniquement avec l'objet JSON demandé.
- "key" : identifiants courts et stables ("persona_1", "angle_1"…). "personaKey" d'un angle reprend la "key" d'un persona.`;

function briefPayload(brief: ProductBrief) {
  return {
    productUrl: brief.productUrl,
    version: brief.version,
    entries: brief.entries.map((entry) => ({
      topic: entry.topic,
      label: BRIEF_QUESTIONS[entry.topic].label,
      /** page = lu sur la page produit ; client = affirmé par la marque ; unknown = inconnu. */
      origin: entry.origin,
      status: entry.answer.status,
      value: entry.answer.value,
    })),
  };
}

/** Message utilisateur : le brief confirmé et le contexte de langue, en JSON délimité. */
export function buildCreativePrompt(brief: ProductBrief, language: LanguageContext): string {
  const languagePayload = {
    packId: language.packId,
    languageName: language.languageName,
    scripts: language.scripts,
    registers: language.registers,
    approvedTerms: language.approvedTerms,
    taboos: language.taboos,
  };
  return [
    "Voici le brief produit confirmé par la marque, puis le contexte de langue.",
    `<brief_json>\n${JSON.stringify(briefPayload(brief))}\n</brief_json>`,
    `<language_json>\n${JSON.stringify(languagePayload)}\n</language_json>`,
    "Construis le portefeuille créatif selon la méthode.",
  ].join("\n\n");
}

/** Relit le brief embarqué dans un prompt (utilisé par le fournisseur simulé). */
export function readBriefFromPrompt(prompt: string): ReturnType<typeof briefPayload> | null {
  const match = /<brief_json>\n([\s\S]*?)\n<\/brief_json>/.exec(prompt);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as ReturnType<typeof briefPayload>;
  } catch {
    return null;
  }
}

export type BriefPayload = NonNullable<ReturnType<typeof readBriefFromPrompt>>;
