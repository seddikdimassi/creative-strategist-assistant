import { z } from "zod";
import { BRIEF_TOPICS, type BriefTopic, type ProductBrief } from "../discovery.js";
import type { EpistemicStatus, SourceRef } from "../epistemic.js";
import { findComplianceIssues, type ComplianceIssue } from "./compliance.js";

/**
 * Portefeuille créatif : persona → angle → sous-angle → concept → hook → mini-script.
 *
 * Deux étages :
 *  1. `RAW_PORTFOLIO_SCHEMA` : ce que le modèle doit renvoyer (sortie structurée stricte) ;
 *  2. `finalizePortfolio` : règles déterministes appliquées APRÈS le modèle, sans lui faire confiance :
 *     identifiants, sources reliées au brief, plafonds de confiance, sécurité des angles,
 *     relecture native obligatoire de toute ligne en Derja.
 */

export const PORTFOLIO_LIMITS = {
  personas: 4,
  angles: 8,
  subAnglesPerAngle: 3,
  conceptsPerSubAngle: 2,
  hooksPerConcept: 3,
  beatsPerScript: 8,
  textChars: 600,
} as const;

/** Statuts qu'un modèle peut revendiquer : jamais `fact` (réservé à la page) ni `claim` (réservé au client). */
const GENERATED_STATUS = z.enum(["inference", "hypothesis"]);
const TOPIC = z.enum(BRIEF_TOPICS);
const SCRIPT = z.enum(["arabic", "latin", "arabizi"]);

export const CONCEPT_FORMATS = [
  "ugc_testimonial",
  "demo",
  "problem_solution",
  "before_after",
  "unboxing",
  "street_interview",
  "comparison",
] as const;

export const CLAIM_KINDS = ["none", "benefit", "health"] as const;

const marking = {
  /** Thèmes du brief sur lesquels l'élément s'appuie. */
  basis: z.array(TOPIC),
  status: GENERATED_STATUS,
  /** Confiance entre 0 et 1, plafonnée ensuite selon le statut. */
  confidence: z.number(),
};

const RAW_HOOK = z.object({
  /** Accroche dans la langue du pack (Derja), à faire relire. */
  text: z.string(),
  script: SCRIPT,
  /** Registre visé (ex. familier, jeune, familial). */
  register: z.string(),
  /** Traduction française, pour la relecture et le client. */
  translationFr: z.string(),
});

const RAW_BEAT = z.object({
  /** Repère temporel, ex. « 0-3 s ». */
  timing: z.string(),
  visual: z.string(),
  /** Voix off dans la langue du pack (Derja), à faire relire. */
  voiceover: z.string(),
  onScreenText: z.string(),
  translationFr: z.string(),
});

const RAW_CONCEPT = z.object({
  title: z.string(),
  format: z.enum(CONCEPT_FORMATS),
  description: z.string(),
  hooks: z.array(RAW_HOOK),
  miniScript: z.object({ durationSeconds: z.number(), beats: z.array(RAW_BEAT) }),
});

const RAW_SUB_ANGLE = z.object({
  title: z.string(),
  rationale: z.string(),
  concepts: z.array(RAW_CONCEPT),
});

const RAW_ANGLE = z.object({
  key: z.string(),
  personaKey: z.string(),
  title: z.string(),
  /** La promesse faite au client final, en français. */
  promise: z.string(),
  /** Nature de la promesse : aucune, bénéfice produit, ou santé (jamais servie sans validation). */
  claimKind: z.enum(CLAIM_KINDS),
  /** Force estimée par le modèle, entre 0 et 1 : une hypothèse, pas une mesure de performance. */
  strength: z.number(),
  ...marking,
  subAngles: z.array(RAW_SUB_ANGLE),
});

const RAW_PERSONA = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string(),
  motivations: z.array(z.string()),
  objections: z.array(z.string()),
  ...marking,
});

export const RAW_PORTFOLIO_SCHEMA = z.object({
  personas: z.array(RAW_PERSONA),
  angles: z.array(RAW_ANGLE),
  /** Points d'attention du modèle (manques du brief, risques). */
  warnings: z.array(z.string()),
});
export type RawPortfolio = z.infer<typeof RAW_PORTFOLIO_SCHEMA>;

// ---------------------------------------------------------------------------------------------
// Portefeuille final
// ---------------------------------------------------------------------------------------------

export interface Marking {
  readonly status: EpistemicStatus;
  readonly confidence: number;
  readonly sources: readonly SourceRef[];
  readonly producedAt: string;
}

/** Toute ligne générée dans la langue du pack attend une relecture native avant d'être valide. */
export type NativeReview = "pending_native_review" | "approved" | "rejected";

export interface Hook extends Marking {
  readonly id: string;
  readonly text: string;
  readonly script: z.infer<typeof SCRIPT>;
  readonly register: string;
  readonly translationFr: string;
  readonly review: NativeReview;
}

export interface ScriptBeat {
  readonly timing: string;
  readonly visual: string;
  readonly voiceover: string;
  readonly onScreenText: string;
  readonly translationFr: string;
}

export interface MiniScript extends Marking {
  readonly durationSeconds: number;
  readonly beats: readonly ScriptBeat[];
  readonly review: NativeReview;
}

export interface Concept {
  readonly id: string;
  readonly title: string;
  readonly format: (typeof CONCEPT_FORMATS)[number];
  readonly description: string;
  readonly hooks: readonly Hook[];
  readonly miniScript: MiniScript;
}

export interface SubAngle {
  readonly id: string;
  readonly title: string;
  readonly rationale: string;
  readonly concepts: readonly Concept[];
}

/**
 * Sécurité d'un angle, calculée par nos règles (jamais déclarée par le modèle) :
 *  - `safe`             : aucune promesse de résultat ;
 *  - `needs_validation` : promesse de bénéfice avec preuve fournie par le client, à valider par un humain ;
 *  - `needs_proof`      : promesse de bénéfice sans preuve dans le brief ;
 *  - `blocked`          : promesse de santé, de diagnostic ou de résultat garanti : jamais servie en l'état.
 */
export type AngleSafety = "safe" | "needs_validation" | "needs_proof" | "blocked";

export interface Angle extends Marking {
  readonly id: string;
  readonly personaId: string;
  readonly title: string;
  readonly promise: string;
  readonly claimKind: (typeof CLAIM_KINDS)[number];
  readonly strength: number;
  readonly safety: AngleSafety;
  readonly compliance: readonly ComplianceIssue[];
  readonly subAngles: readonly SubAngle[];
}

export interface Persona extends Marking {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly motivations: readonly string[];
  readonly objections: readonly string[];
}

export interface PortfolioMeta {
  readonly providerId: string;
  readonly model: string;
  /** Vrai si le portefeuille vient d'un fournisseur simulé : à ne jamais présenter comme réel. */
  readonly simulated: boolean;
  readonly promptVersion: string;
  readonly languagePackId: string;
}

export interface CreativePortfolio {
  readonly productUrl: string;
  readonly briefVersion: number;
  readonly generatedAt: string;
  readonly meta: PortfolioMeta;
  readonly personas: readonly Persona[];
  readonly angles: readonly Angle[];
  readonly warnings: readonly string[];
}

/** Plafonds de confiance par statut : une inférence du modèle n'est jamais une certitude. */
export const CONFIDENCE_CAP: Readonly<Record<"inference" | "hypothesis", number>> = {
  inference: 0.75,
  hypothesis: 0.5,
};

const clip = (text: string): string => text.trim().slice(0, PORTFOLIO_LIMITS.textChars);
const clamp01 = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/**
 * Relie l'élément aux entrées connues du brief. Un thème inconnu du brief ne peut pas servir d'appui :
 * sans appui restant, l'élément devient une hypothèse.
 */
function markFrom(
  raw: { basis: readonly BriefTopic[]; status: "inference" | "hypothesis"; confidence: number },
  brief: ProductBrief,
  now: string,
): Marking {
  const known = [...new Set(raw.basis)].filter((topic) => {
    const entry = brief.entries.find((candidate) => candidate.topic === topic);
    return entry !== undefined && entry.origin !== "unknown";
  });
  const status = known.length === 0 ? "hypothesis" : raw.status;
  return {
    status,
    confidence: Math.min(clamp01(raw.confidence), CONFIDENCE_CAP[status]),
    sources: known.map((topic) => ({
      ref: `brief:v${brief.version}#${topic}`,
      observedAt: brief.entries.find((entry) => entry.topic === topic)?.answer.producedAt ?? now,
    })),
    producedAt: now,
  };
}

function hasProof(brief: ProductBrief): boolean {
  return brief.entries.some((entry) => entry.topic === "proof" && entry.origin !== "unknown");
}

function safetyOf(
  claimKind: Angle["claimKind"],
  issues: readonly ComplianceIssue[],
  brief: ProductBrief,
): AngleSafety {
  if (claimKind === "health" || issues.some((issue) => issue.severity === "block")) {
    return "blocked";
  }
  if (claimKind === "benefit") return hasProof(brief) ? "needs_validation" : "needs_proof";
  return issues.length > 0 ? "needs_validation" : "safe";
}

/** Applique les règles DERJA à la sortie brute du modèle. Déterministe, sans appel externe. */
export function finalizePortfolio(
  raw: RawPortfolio,
  brief: ProductBrief,
  meta: PortfolioMeta,
  now: string,
): CreativePortfolio {
  const personas = raw.personas
    .slice(0, PORTFOLIO_LIMITS.personas)
    .map((persona, index): Persona => ({
      id: `p${index + 1}`,
      label: clip(persona.label),
      description: clip(persona.description),
      motivations: persona.motivations.slice(0, 5).map(clip),
      objections: persona.objections.slice(0, 5).map(clip),
      ...markFrom(persona, brief, now),
    }));
  const personaIdByKey = new Map(
    raw.personas
      .slice(0, PORTFOLIO_LIMITS.personas)
      .map((persona, index) => [persona.key, `p${index + 1}`]),
  );

  const angles = raw.angles
    // Un angle sans persona existante est écarté : il ne serait rattaché à personne.
    .filter((angle) => personaIdByKey.has(angle.personaKey))
    .slice(0, PORTFOLIO_LIMITS.angles)
    .map((angle, angleIndex): Angle => {
      const angleId = `a${angleIndex + 1}`;
      const marking = markFrom(angle, brief, now);
      const subAngles = angle.subAngles
        .slice(0, PORTFOLIO_LIMITS.subAnglesPerAngle)
        .map((sub, subIndex): SubAngle => {
          const subId = `${angleId}s${subIndex + 1}`;
          return {
            id: subId,
            title: clip(sub.title),
            rationale: clip(sub.rationale),
            concepts: sub.concepts
              .slice(0, PORTFOLIO_LIMITS.conceptsPerSubAngle)
              .map((concept, conceptIndex): Concept => {
                const conceptId = `${subId}c${conceptIndex + 1}`;
                // Toute ligne en Derja générée est une hypothèse tant qu'un natif ne l'a pas relue.
                const generated: Marking = {
                  status: "hypothesis",
                  confidence: Math.min(marking.confidence, CONFIDENCE_CAP.hypothesis),
                  sources: marking.sources,
                  producedAt: now,
                };
                return {
                  id: conceptId,
                  title: clip(concept.title),
                  format: concept.format,
                  description: clip(concept.description),
                  hooks: concept.hooks
                    .slice(0, PORTFOLIO_LIMITS.hooksPerConcept)
                    .map((hook, hookIndex): Hook => ({
                      id: `${conceptId}h${hookIndex + 1}`,
                      text: clip(hook.text),
                      script: hook.script,
                      register: clip(hook.register),
                      translationFr: clip(hook.translationFr),
                      review: "pending_native_review",
                      ...generated,
                    })),
                  miniScript: {
                    durationSeconds: Math.round(
                      Math.min(90, Math.max(5, concept.miniScript.durationSeconds || 30)),
                    ),
                    beats: concept.miniScript.beats
                      .slice(0, PORTFOLIO_LIMITS.beatsPerScript)
                      .map((beat) => ({
                        timing: clip(beat.timing),
                        visual: clip(beat.visual),
                        voiceover: clip(beat.voiceover),
                        onScreenText: clip(beat.onScreenText),
                        translationFr: clip(beat.translationFr),
                      })),
                    review: "pending_native_review",
                    ...generated,
                  },
                };
              }),
          };
        });
      const compliance = findComplianceIssues([
        angle.title,
        angle.promise,
        ...subAngles.flatMap((sub) =>
          sub.concepts.flatMap((concept) => [
            concept.title,
            concept.description,
            ...concept.hooks.map((hook) => hook.translationFr),
            ...concept.miniScript.beats.flatMap((beat) => [beat.translationFr, beat.onScreenText]),
          ]),
        ),
      ]);
      return {
        id: angleId,
        personaId: personaIdByKey.get(angle.personaKey) ?? "",
        title: clip(angle.title),
        promise: clip(angle.promise),
        claimKind: angle.claimKind,
        strength: clamp01(angle.strength),
        safety: safetyOf(angle.claimKind, compliance, brief),
        compliance,
        subAngles,
        ...marking,
      };
    });

  return {
    productUrl: brief.productUrl,
    briefVersion: brief.version,
    generatedAt: now,
    meta,
    personas,
    angles,
    warnings: raw.warnings.slice(0, 10).map(clip),
  };
}

const SAFETY_RANK: Readonly<Record<AngleSafety, number>> = {
  safe: 0,
  needs_validation: 1,
  needs_proof: 2,
  blocked: 3,
};

/**
 * L'angle offert en freemium : le plus sûr d'abord, puis le plus fort. Jamais un angle bloqué.
 * `null` si aucun angle n'est présentable.
 */
export function pickFreeAngle(portfolio: CreativePortfolio): Angle | null {
  const candidates = portfolio.angles.filter(
    (angle) => angle.safety !== "blocked" && angle.subAngles.some((s) => s.concepts.length > 0),
  );
  const [best] = [...candidates].sort(
    (a, b) => SAFETY_RANK[a.safety] - SAFETY_RANK[b.safety] || b.strength - a.strength,
  );
  return best ?? null;
}
