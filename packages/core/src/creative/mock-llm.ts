import type { BriefTopic } from "../discovery.js";
import { NO_USAGE, type LlmProvider, type LlmRequest, type LlmResult } from "./llm.js";
import type { RawPortfolio } from "./portfolio.js";
import { readBriefFromPrompt, type BriefPayload } from "./prompt.js";

/**
 * Fournisseur simulé : aucun appel réseau, aucun coût. Il renvoie un portefeuille réaliste par sa
 * STRUCTURE (personas, angles, concepts, hooks, scripts reliés au brief), pour tester toute la chaîne
 * avant d'avoir une clé API. Il n'écrit AUCUNE expression en Derja : chaque ligne qui devrait l'être
 * est marquée « [Derja simulée] » suivie de l'idée en français. Le portefeuille est marqué `simulated`.
 */
export const MOCK_PROVIDER_ID = "mock";
export const MOCK_MODEL = "mock-creative-v1";
export const SIMULATED_DERJA_PREFIX = "[Derja simulée]";

function known(brief: BriefPayload, topic: BriefTopic): string | null {
  const entry = brief.entries.find((candidate) => candidate.topic === topic);
  return entry && entry.origin !== "unknown" && entry.value ? entry.value : null;
}

const derja = (idea: string): string => `${SIMULATED_DERJA_PREFIX} ${idea}`;

function concept(
  title: string,
  format: RawPortfolio["angles"][number]["subAngles"][number]["concepts"][number]["format"],
  description: string,
  hookIdeas: readonly string[],
  scenes: readonly [visual: string, line: string][],
) {
  return {
    title,
    format,
    description,
    hooks: hookIdeas.map((idea) => ({
      text: derja(idea),
      script: "latin" as const,
      register: "familier",
      translationFr: idea,
    })),
    miniScript: {
      durationSeconds: 25,
      beats: scenes.map(([visual, line], index) => ({
        timing: `${index * 6}-${index * 6 + 6} s`,
        visual,
        voiceover: derja(line),
        onScreenText: index === scenes.length - 1 ? "Commandez maintenant" : "",
        translationFr: line,
      })),
    },
  };
}

/** Portefeuille simulé, construit uniquement à partir de ce que le brief contient. */
export function simulatedPortfolio(brief: BriefPayload): RawPortfolio {
  const product = known(brief, "product") ?? "ce produit";
  const price = known(brief, "price");
  const audience = known(brief, "audience");
  const problem = known(brief, "problem");
  const delivery = known(brief, "delivery");
  const proof = known(brief, "proof");

  const warnings: string[] = [];
  if (!audience) warnings.push("Cible non confirmée : les personas sont des hypothèses à tester.");
  if (!problem)
    warnings.push("Problème client non renseigné : les angles « problème » sont fragiles.");
  if (!proof)
    warnings.push("Aucune preuve dans le brief : toute promesse de bénéfice reste à prouver.");

  return {
    personas: [
      {
        key: "persona_1",
        label: audience ? "Cible principale déclarée" : "Acheteuse attentive au prix",
        description: audience
          ? `La cible décrite par la marque : ${audience}.`
          : "Achète en ligne quand l'offre est claire et le prix rassurant.",
        motivations: [
          problem ? `Régler : ${problem}` : "Faire une bonne affaire",
          "Gagner du temps",
        ],
        objections: ["Est-ce que ça marche vraiment ?", "Et si le colis n'arrive pas ?"],
        basis: audience ? ["audience", "problem"] : ["price"],
        status: audience ? "inference" : "hypothesis",
        confidence: audience ? 0.7 : 0.4,
      },
      {
        key: "persona_2",
        label: "Personne qui cherche un cadeau",
        description: `Offre ${product} à un proche et veut faire plaisir sans se tromper.`,
        motivations: ["Faire plaisir", "Trouver une idée originale"],
        objections: ["Le cadeau va-t-il plaire ?", "Arrivera-t-il à temps ?"],
        basis: ["product"],
        status: "hypothesis",
        confidence: 0.45,
      },
      {
        key: "persona_3",
        label: "Acheteur prudent",
        description:
          "Hésite à commander en ligne : veut voir le produit fonctionner avant d'acheter.",
        motivations: ["Être rassuré", "Voir une démonstration"],
        objections: ["Méfiance envers les pages en ligne", "Peur d'une contrefaçon"],
        basis: ["product", "delivery"],
        status: "hypothesis",
        confidence: 0.4,
      },
    ],
    angles: [
      {
        key: "angle_1",
        personaKey: "persona_1",
        title: "Le problème du quotidien réglé",
        promise: problem
          ? `${product} aide à régler : ${problem}.`
          : `${product} rend le quotidien plus simple.`,
        claimKind: "benefit",
        strength: 0.8,
        basis: problem ? ["problem", "product"] : ["product"],
        status: problem ? "inference" : "hypothesis",
        confidence: problem ? 0.65 : 0.4,
        subAngles: [
          {
            title: "La galère avant",
            rationale: "Montrer la situation pénible que la cible reconnaît tout de suite.",
            concepts: [
              concept(
                "Le moment où tout bascule",
                "problem_solution",
                `Une personne vit le problème, découvre ${product}, puis la situation change.`,
                [
                  "Toi aussi tu vis ça tous les jours ?",
                  "Arrête de te compliquer la vie",
                  "Regarde ce qui a changé chez moi",
                ],
                [
                  ["Plan serré sur la situation pénible", "Chaque jour c'était la même histoire"],
                  [`Découverte de ${product}`, "Jusqu'au jour où j'ai essayé ça"],
                  ["Démonstration simple du produit", "Regarde comme c'est simple"],
                  ["Produit en main, sourire", "Commande-le, tu me remercieras"],
                ],
              ),
            ],
          },
          {
            title: "La démonstration qui convainc",
            rationale: "Prouver par l'image plutôt que par la promesse.",
            concepts: [
              concept(
                "Test en direct",
                "demo",
                `Démonstration sans coupe de ${product}, dans un décor réel.`,
                [
                  "Je teste devant toi, sans montage",
                  "Tu ne me crois pas ? Regarde",
                  "Trois secondes pour comprendre",
                ],
                [
                  ["Produit sorti de la boîte", "Je le teste devant toi"],
                  ["Utilisation réelle, plan large", "Pas de montage, c'est en direct"],
                  ["Gros plan sur le détail qui compte", "Voilà ce qui fait la différence"],
                  ["Appel à l'action", "Le lien est en description"],
                ],
              ),
            ],
          },
        ],
      },
      {
        key: "angle_2",
        personaKey: "persona_1",
        title: "Le bon prix, sans mauvaise surprise",
        promise: price
          ? `Le prix affiché : ${price}, sans surprise.`
          : "Un prix clair, sans surprise.",
        claimKind: "none",
        strength: 0.65,
        basis: price ? ["price", "offer"] : ["offer"],
        status: price ? "inference" : "hypothesis",
        confidence: price ? 0.7 : 0.35,
        subAngles: [
          {
            title: "Le prix dit franchement",
            rationale: "Annoncer le prix tôt pour rassurer et filtrer.",
            concepts: [
              concept(
                "Prix annoncé en 3 secondes",
                "ugc_testimonial",
                "Une personne annonce le prix d'entrée de jeu, puis montre ce qu'on reçoit.",
                [
                  "Devine combien je l'ai payé",
                  "Le prix ? Je te le dis tout de suite",
                  "Pas cher et pourtant…",
                ],
                [
                  ["Visage face caméra", "Je te dis le prix tout de suite"],
                  ["Déballage du colis", "Voilà ce que tu reçois"],
                  ["Produit utilisé", "Pour ce prix, franchement"],
                  ["Prix à l'écran", "Le lien pour commander est juste en dessous"],
                ],
              ),
            ],
          },
        ],
      },
      {
        key: "angle_3",
        personaKey: "persona_2",
        title: "Le cadeau qui fait plaisir",
        promise: `${product}, une idée de cadeau qui sort de l'ordinaire.`,
        claimKind: "none",
        strength: 0.6,
        basis: ["product"],
        status: "hypothesis",
        confidence: 0.45,
        subAngles: [
          {
            title: "La réaction de celui qui reçoit",
            rationale: "Le plaisir de voir l'autre content.",
            concepts: [
              concept(
                "Le déballage surprise",
                "unboxing",
                `Un proche découvre ${product} en cadeau.`,
                [
                  "Regarde sa réaction",
                  "Le cadeau que personne n'attendait",
                  "Tu cherches une idée de cadeau ?",
                ],
                [
                  ["Paquet cadeau tendu", "Je lui ai fait une surprise"],
                  ["Ouverture du paquet", "Regarde sa réaction"],
                  ["Utilisation ensemble", "Un cadeau qui sert vraiment"],
                  ["Appel à l'action", "Commande le tien"],
                ],
              ),
            ],
          },
        ],
      },
      {
        key: "angle_4",
        personaKey: "persona_3",
        title: "Voir avant de croire",
        promise: delivery
          ? `Le produit montré tel quel, livraison : ${delivery}.`
          : "Le produit montré tel qu'il est, sans retouche.",
        claimKind: "none",
        strength: 0.55,
        basis: delivery ? ["product", "delivery"] : ["product"],
        status: "hypothesis",
        confidence: 0.4,
        subAngles: [
          {
            title: "Le vrai produit, sans filtre",
            rationale: "Lever la méfiance par la transparence.",
            concepts: [
              concept(
                "Questions de passants",
                "street_interview",
                `Des passants découvrent et manipulent ${product}.`,
                [
                  "On a demandé aux gens dans la rue",
                  "Ils ne savaient pas ce que c'était",
                  "Leur avis honnête",
                ],
                [
                  ["Micro tendu à un passant", "Tu sais ce que c'est ?"],
                  ["Le passant teste le produit", "Essaie, dis-moi ce que tu en penses"],
                  ["Réaction spontanée", "Son avis, sans filtre"],
                  ["Appel à l'action", "À toi de juger"],
                ],
              ),
            ],
          },
        ],
      },
    ],
    warnings,
  };
}

/** Estimation grossière (≈ 4 caractères par jeton), pour que l'usage simulé ait un ordre de grandeur. */
const roughTokens = (text: string): number => Math.ceil(text.length / 4);

export function createMockLlmProvider(): LlmProvider {
  return {
    id: MOCK_PROVIDER_ID,
    simulated: true,
    async complete<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
      if (request.task !== "creative_brief") {
        return { ok: false, error: "not_configured", providerId: MOCK_PROVIDER_ID, detail: "task" };
      }
      const brief = readBriefFromPrompt(request.prompt);
      if (!brief) {
        return {
          ok: false,
          error: "invalid_output",
          providerId: MOCK_PROVIDER_ID,
          detail: "brief",
        };
      }
      const raw = simulatedPortfolio(brief);
      // Même contrôle qu'une sortie structurée réelle : la sortie doit respecter le schéma demandé.
      const parsed = request.schema.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          error: "invalid_output",
          providerId: MOCK_PROVIDER_ID,
          model: MOCK_MODEL,
        };
      }
      return {
        ok: true,
        output: parsed.data,
        providerId: MOCK_PROVIDER_ID,
        model: MOCK_MODEL,
        usage: {
          ...NO_USAGE,
          inputTokens: roughTokens(request.system + request.prompt),
          outputTokens: roughTokens(JSON.stringify(raw)),
        },
      };
    },
  };
}
