/**
 * Produit fictif commun à tous les exemples de la bibliothèque. Chaque exemple ajoute au brief les
 * seuls faits supplémentaires qu'il utilise (offre, avis…), tous fictifs eux aussi.
 */
const NOUR =
  "Crème mains Nour (produit fictif) : tube de 75 ml au beurre de karité, texture non grasse qui ne colle pas (indiqué sur la page). Bénéfice confirmé par la marque : mains plus douces au toucher. Paiement à la livraison.";

/** Brief fictif d'un exemple : le produit commun, plus les faits propres à l'exemple. */
export function nourBrief(...extra: readonly string[]): string {
  return [NOUR, ...extra].join(" ");
}

/** Mention affichée avec chaque exemple. */
export const EXAMPLE_NOTICE =
  "Exemple fictif, écrit en français pour comprendre la méthode. Les phrases en Derja proposées à vos clients viennent du lexique relu par des relecteurs natifs.";
