import { canRecommend, type ProductBrief } from "../discovery.js";
import type { LlmError, LlmProvider, LlmUsage } from "./llm.js";
import { finalizePortfolio, RAW_PORTFOLIO_SCHEMA, type CreativePortfolio } from "./portfolio.js";
import {
  buildCreativePrompt,
  CREATIVE_PROMPT_VERSION,
  CREATIVE_SYSTEM_PROMPT,
  type LanguageContext,
} from "./prompt.js";

/** Plafond de sortie : de quoi écrire 3 personas, 6 angles et leurs concepts sans couper. */
export const CREATIVE_MAX_OUTPUT_TOKENS = 16_000;

export type GenerationError = "brief_not_confirmed" | "empty_portfolio" | LlmError;

export type GeneratePortfolioResult =
  | {
      readonly ok: true;
      readonly portfolio: CreativePortfolio;
      readonly usage: LlmUsage;
    }
  | {
      readonly ok: false;
      readonly error: GenerationError;
      readonly usage?: LlmUsage;
      readonly detail?: string;
    };

/**
 * Génère le portefeuille créatif d'un brief confirmé.
 * Refuse tout brief non confirmé (AC-21) ; la sortie du modèle passe ensuite par les règles DERJA.
 */
export async function generatePortfolio(input: {
  readonly brief: ProductBrief;
  readonly language: LanguageContext;
  readonly provider: LlmProvider;
  readonly now: string;
}): Promise<GeneratePortfolioResult> {
  const { brief, language, provider, now } = input;
  if (!canRecommend(brief)) return { ok: false, error: "brief_not_confirmed" };

  const result = await provider.complete({
    task: "creative_brief",
    system: CREATIVE_SYSTEM_PROMPT,
    prompt: buildCreativePrompt(brief, language),
    schema: RAW_PORTFOLIO_SCHEMA,
    maxOutputTokens: CREATIVE_MAX_OUTPUT_TOKENS,
  });
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      ...(result.usage ? { usage: result.usage } : {}),
      ...(result.detail ? { detail: result.detail } : {}),
    };
  }

  const portfolio = finalizePortfolio(
    result.output,
    brief,
    {
      providerId: result.providerId,
      model: result.model,
      simulated: provider.simulated,
      promptVersion: CREATIVE_PROMPT_VERSION,
      languagePackId: language.packId,
    },
    now,
  );
  if (portfolio.personas.length === 0 || portfolio.angles.length === 0) {
    return { ok: false, error: "empty_portfolio", usage: result.usage };
  }
  return { ok: true, portfolio, usage: result.usage };
}
