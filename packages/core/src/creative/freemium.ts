import {
  pickFreeAngle,
  type Angle,
  type Concept,
  type CreativePortfolio,
  type Persona,
  type PortfolioMeta,
  type SubAngle,
} from "./portfolio.js";

/**
 * Vue freemium d'un portefeuille, calculée CÔTÉ SERVEUR : le contenu verrouillé n'est jamais envoyé
 * au navigateur (un flou en CSS se contourne en lisant la réponse réseau).
 *  - gratuit : 1 persona visible (les autres en simple emplacement), 1 angle (le plus sûr puis
 *    le plus fort), 1 résultat complet (1 concept avec ses hooks et son mini-script) ;
 *  - débloqué : tout le portefeuille, sauf le contenu des angles bloqués (jamais servi).
 */
export type PortfolioAccess = "free" | "unlocked";

export interface Locked {
  readonly id: string;
  readonly locked: true;
}

export type PersonaView = (Persona & { readonly locked: false }) | Locked;
export type ConceptView = (Concept & { readonly locked: false }) | Locked;
export interface SubAngleView extends Omit<SubAngle, "concepts"> {
  readonly locked: false;
  readonly concepts: readonly ConceptView[];
}
export interface AngleView extends Omit<Angle, "subAngles"> {
  readonly locked: false;
  /** Vrai pour l'angle offert en freemium. */
  readonly free: boolean;
  readonly subAngles: readonly (SubAngleView | Locked)[];
}
export type AngleViewOrLocked = AngleView | (Locked & { readonly personaId: string });

export interface PortfolioCounts {
  readonly personas: number;
  readonly angles: number;
  readonly concepts: number;
  readonly hooks: number;
}

export interface PortfolioView {
  readonly access: PortfolioAccess;
  readonly productUrl: string;
  readonly briefVersion: number;
  readonly generatedAt: string;
  readonly meta: PortfolioMeta;
  readonly warnings: readonly string[];
  readonly freeAngleId: string | null;
  readonly personas: readonly PersonaView[];
  readonly angles: readonly AngleViewOrLocked[];
  /** Totaux du portefeuille complet, pour montrer ce que le déblocage apporte. */
  readonly counts: PortfolioCounts;
}

const lock = (id: string): Locked => ({ id, locked: true });

function countsOf(portfolio: CreativePortfolio): PortfolioCounts {
  const concepts = portfolio.angles.flatMap((a) => a.subAngles.flatMap((s) => s.concepts));
  return {
    personas: portfolio.personas.length,
    angles: portfolio.angles.length,
    concepts: concepts.length,
    hooks: concepts.reduce((sum, concept) => sum + concept.hooks.length, 0),
  };
}

function fullAngle(angle: Angle, free: boolean): AngleView {
  // Un angle bloqué (santé, résultat garanti) garde son titre et la raison, jamais son contenu.
  const subAngles =
    angle.safety === "blocked"
      ? angle.subAngles.map((sub) => lock(sub.id))
      : angle.subAngles.map((sub): SubAngleView => ({
          ...sub,
          locked: false,
          concepts: sub.concepts.map((concept) => ({ ...concept, locked: false as const })),
        }));
  return { ...angle, locked: false, free, subAngles };
}

/** Angle gratuit : seul le premier concept du premier sous-angle exploitable est servi. */
function freeAngle(angle: Angle): AngleView {
  const firstSub = angle.subAngles.find((sub) => sub.concepts.length > 0);
  return {
    ...angle,
    locked: false,
    free: true,
    subAngles: angle.subAngles.map((sub) =>
      sub !== firstSub
        ? lock(sub.id)
        : {
            ...sub,
            locked: false as const,
            concepts: sub.concepts.map((concept, index) =>
              index === 0 ? { ...concept, locked: false as const } : lock(concept.id),
            ),
          },
    ),
  };
}

export function portfolioView(
  portfolio: CreativePortfolio,
  access: PortfolioAccess,
): PortfolioView {
  const free = pickFreeAngle(portfolio);
  const base = {
    access,
    productUrl: portfolio.productUrl,
    briefVersion: portfolio.briefVersion,
    generatedAt: portfolio.generatedAt,
    meta: portfolio.meta,
    warnings: portfolio.warnings,
    freeAngleId: free?.id ?? null,
    counts: countsOf(portfolio),
  };

  if (access === "unlocked") {
    return {
      ...base,
      personas: portfolio.personas.map((persona) => ({ ...persona, locked: false as const })),
      angles: portfolio.angles.map((angle) => fullAngle(angle, angle.id === free?.id)),
    };
  }

  // Persona visible : celle de l'angle offert ; à défaut, la première.
  const visiblePersonaId = free?.personaId ?? portfolio.personas[0]?.id;
  return {
    ...base,
    personas: portfolio.personas.map((persona) =>
      persona.id === visiblePersonaId ? { ...persona, locked: false as const } : lock(persona.id),
    ),
    angles: portfolio.angles.map((angle) =>
      angle.id === free?.id ? freeAngle(angle) : { ...lock(angle.id), personaId: angle.personaId },
    ),
  };
}
