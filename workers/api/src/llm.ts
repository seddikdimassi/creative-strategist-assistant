import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import {
  createMockLlmProvider,
  NO_USAGE,
  type LlmProvider,
  type LlmRequest,
  type LlmResult,
  type LlmTask,
  type LlmUsage,
} from "@jalgha/core";

/**
 * Fournisseurs LLM côté serveur. Par défaut : le fournisseur simulé (aucun coût).
 * Claude ne s'active qu'avec `LLM_PROVIDER=claude` ET le secret `ANTHROPIC_API_KEY` (Cloudflare Secrets).
 */
export const CLAUDE_PROVIDER_ID = "claude";

/** Haiku pour l'extraction, Sonnet pour les briefs créatifs (décision MVP). */
export const CLAUDE_MODELS: Readonly<Record<LlmTask, string>> = {
  extraction: "claude-haiku-5-5",
  creative_brief: "claude-sonnet-5-5",
};

/**
 * Repli côté serveur si le modèle refuse (politique de sécurité) : l'API relance la même requête
 * sur un modèle de repli choisi selon la catégorie du refus. Disponible pour Sonnet 5.5, pas pour Haiku 5.5.
 */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MODELS_WITH_FALLBACK = new Set(["claude-sonnet-5-5"]);

function usageOf(usage: {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number | null;
  cache_creation_input_tokens: number | null;
}): LlmUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createClaudeProvider(options: {
  readonly apiKey: string;
  /** Injecté par les tests ; en production, le fetch du Worker. */
  readonly fetch?: typeof fetch;
}): LlmProvider {
  const client = new Anthropic({
    apiKey: options.apiKey,
    maxRetries: 2,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  return {
    id: CLAUDE_PROVIDER_ID,
    simulated: false,
    async complete<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
      const model = CLAUDE_MODELS[request.task];
      try {
        const response = await client.beta.messages.create({
          model,
          max_tokens: request.maxOutputTokens,
          // Prompt système figé et mis en cache : seul le message utilisateur varie.
          system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: request.prompt }],
          output_config: { format: betaZodOutputFormat(request.schema) },
          ...(MODELS_WITH_FALLBACK.has(model)
            ? { betas: [FALLBACK_BETA], fallbacks: "default" as const }
            : {}),
        });
        const usage = usageOf(response.usage);
        const base = { providerId: CLAUDE_PROVIDER_ID, model: response.model, usage };
        if (response.stop_reason === "refusal") {
          return {
            ok: false,
            error: "refused",
            ...base,
            detail: response.stop_details?.category ?? "",
          };
        }
        if (response.stop_reason === "max_tokens")
          return { ok: false, error: "truncated", ...base };
        // Sortie structurée : un seul bloc texte JSON, revalidé ici contre le schéma strict.
        const text = response.content
          .flatMap((block) => (block.type === "text" ? [block.text] : []))
          .join("");
        const parsed = request.schema.safeParse(parseJson(text));
        if (!parsed.success) return { ok: false, error: "invalid_output", ...base };
        return { ok: true, output: parsed.data, ...base };
      } catch (error) {
        const base = { providerId: CLAUDE_PROVIDER_ID, model, usage: NO_USAGE };
        if (error instanceof Anthropic.RateLimitError)
          return { ok: false, error: "rate_limited", ...base };
        if (error instanceof Anthropic.APIError) {
          // Statut HTTP seulement : jamais le message brut (il peut contenir des extraits de la requête).
          return {
            ok: false,
            error: "provider_error",
            ...base,
            detail: `http_${error.status ?? "none"}`,
          };
        }
        return { ok: false, error: "provider_error", ...base, detail: "client" };
      }
    },
  };
}

/** Fournisseur affiché quand Claude est demandé sans clé : rien n'est généré, rien n'est inventé. */
function unconfiguredProvider(): LlmProvider {
  return {
    id: CLAUDE_PROVIDER_ID,
    simulated: false,
    complete: async () => ({ ok: false, error: "not_configured", providerId: CLAUDE_PROVIDER_ID }),
  };
}

export function getLlmProvider(env: {
  readonly LLM_PROVIDER?: string;
  readonly ANTHROPIC_API_KEY?: string;
}): LlmProvider {
  if (env.LLM_PROVIDER !== "claude") return createMockLlmProvider();
  return env.ANTHROPIC_API_KEY
    ? createClaudeProvider({ apiKey: env.ANTHROPIC_API_KEY })
    : unconfiguredProvider();
}
