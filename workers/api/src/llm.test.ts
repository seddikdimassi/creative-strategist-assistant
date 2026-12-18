import {
  createMockLlmProvider,
  RAW_PORTFOLIO_SCHEMA,
  simulatedPortfolio,
  type RawPortfolio,
} from "@jalgha/core";
import { describe, expect, it } from "vitest";
import { CLAUDE_MODELS, createClaudeProvider, getLlmProvider } from "./llm.js";

/** Portefeuille valide minimal, renvoyé par la fausse API. */
const OUTPUT: RawPortfolio = simulatedPortfolio({
  productUrl: "https://example.tn/p",
  version: 3,
  entries: [],
});

function messageResponse(overrides: Record<string, unknown> = {}) {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: CLAUDE_MODELS.creative_brief,
    content: [{ type: "text", text: JSON.stringify(OUTPUT) }],
    stop_reason: "end_turn",
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: 1200,
      output_tokens: 3400,
      cache_read_input_tokens: 900,
      cache_creation_input_tokens: 0,
    },
    ...overrides,
  };
}

/** Faux fetch : enregistre la requête envoyée et renvoie une réponse préparée. Aucun appel réseau. */
function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    calls.push({
      url: request.url,
      headers: request.headers,
      body: (await request.json()) as Record<string, unknown>,
    });
    return Response.json(body, { status, headers: { "request-id": "req_test" } });
  };
  return { fetcher: fetcher as typeof fetch, calls };
}

const REQUEST = {
  task: "creative_brief" as const,
  system: "SYSTEME",
  prompt: "BRIEF",
  schema: RAW_PORTFOLIO_SCHEMA,
  maxOutputTokens: 16_000,
};

describe("adaptateur Claude", () => {
  it("envoie Sonnet pour les briefs, prompt système en cache, sortie structurée et repli", async () => {
    const { fetcher, calls } = fakeFetch(200, messageResponse());
    const result = await createClaudeProvider({ apiKey: "sk-test", fetch: fetcher }).complete(
      REQUEST,
    );

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toContain("/v1/messages");
    // La version installée du SDK envoie la clé en « Authorization: Bearer ».
    expect(call?.headers.get("authorization") ?? call?.headers.get("x-api-key")).toContain(
      "sk-test",
    );
    expect(call?.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(call?.body["model"]).toBe("claude-sonnet-5-5");
    expect(call?.body["max_tokens"]).toBe(16_000);
    expect(call?.body["fallbacks"]).toBe("default");
    expect(call?.body["system"]).toEqual([
      { type: "text", text: "SYSTEME", cache_control: { type: "ephemeral" } },
    ]);
    expect(call?.body["messages"]).toEqual([{ role: "user", content: "BRIEF" }]);
    const format = (call?.body["output_config"] as { format: { type: string } }).format;
    expect(format.type).toBe("json_schema");

    if (!result.ok) throw new Error(result.error);
    expect(result.output.personas).toHaveLength(3);
    expect(result.usage).toEqual({
      inputTokens: 1200,
      outputTokens: 3400,
      cacheReadTokens: 900,
      cacheWriteTokens: 0,
    });
  });

  it("utilise Haiku pour l'extraction, sans repli (non proposé sur Haiku)", async () => {
    const { fetcher, calls } = fakeFetch(200, messageResponse({ model: CLAUDE_MODELS.extraction }));
    await createClaudeProvider({ apiKey: "sk-test", fetch: fetcher }).complete({
      ...REQUEST,
      task: "extraction",
    });
    expect(calls[0]?.body["model"]).toBe("claude-haiku-5-5");
    expect(calls[0]?.body["fallbacks"]).toBeUndefined();
  });

  it("traduit un refus et une sortie coupée", async () => {
    const refused = fakeFetch(
      200,
      messageResponse({
        content: [],
        stop_reason: "refusal",
        stop_details: { type: "refusal", category: "general_harms", explanation: null },
      }),
    );
    const r1 = await createClaudeProvider({ apiKey: "k", fetch: refused.fetcher }).complete(
      REQUEST,
    );
    expect(r1.ok === false && r1.error).toBe("refused");

    const cut = fakeFetch(
      200,
      messageResponse({
        content: [{ type: "text", text: '{"personas": [' }],
        stop_reason: "max_tokens",
      }),
    );
    const r2 = await createClaudeProvider({ apiKey: "k", fetch: cut.fetcher }).complete(REQUEST);
    expect(r2.ok === false && r2.error).toBe("truncated");
  });

  it("traduit une erreur HTTP sans recopier le message de l'API", async () => {
    const failing = fakeFetch(400, {
      type: "error",
      error: { type: "invalid_request_error", message: "contenu sensible" },
    });
    const result = await createClaudeProvider({ apiKey: "k", fetch: failing.fetcher }).complete(
      REQUEST,
    );
    expect(result).toMatchObject({ ok: false, error: "provider_error", detail: "http_400" });
    expect(JSON.stringify(result)).not.toContain("contenu sensible");
  });
});

describe("choix du fournisseur", () => {
  it("simulé par défaut, Claude seulement avec la clé", async () => {
    expect(getLlmProvider({}).simulated).toBe(true);
    expect(getLlmProvider({ LLM_PROVIDER: "mock" }).id).toBe(createMockLlmProvider().id);
    expect(getLlmProvider({ LLM_PROVIDER: "claude", ANTHROPIC_API_KEY: "k" }).id).toBe("claude");
    const noKey = await getLlmProvider({ LLM_PROVIDER: "claude" }).complete(REQUEST);
    expect(noKey.ok === false && noKey.error).toBe("not_configured");
  });
});
