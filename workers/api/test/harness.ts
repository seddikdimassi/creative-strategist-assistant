import { expect, vi } from "vitest";
import { createApp, type Env } from "../src/index.js";
import type { LlmProvider } from "@jalgha/core";

/** Banc de test de l'API : application, base D1 locale et aides (compte, espace, produit). */

export const ORIGIN = "http://localhost:5173";
export const PRODUCT_URL = "https://www.boutique.example.tn/product/lampe-solaire";
const PAGE = `<html><head><script id="storefront-bootstrap" type="application/json">${JSON.stringify(
  {
    data: {
      store: { currency: "TND" },
      products: [
        { name: "Lampe solaire", urlSlug: "lampe-solaire", salePrice: 29, shippingFee: 7 },
      ],
    },
  },
)}</script></head></html>`;

export interface Call {
  readonly method?: string;
  readonly body?: unknown;
  readonly cookie?: string;
  readonly origin?: string | null;
  readonly env?: Partial<Env>;
}

export function createHarness(getEnv: () => Env, options: { readonly llm?: LlmProvider } = {}) {
  const fetchPage = vi.fn(
    async () => new Response(PAGE, { headers: { "content-type": "text/html" } }),
  );
  const app = createApp({
    fetch: fetchPage,
    resolveHost: async () => ["104.20.23.154"],
    ...(options.llm ? { llm: options.llm } : {}),
  });

  async function call(path: string, opts: Call = {}) {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (opts.cookie) headers["cookie"] = opts.cookie;
    if (opts.origin !== null) headers["origin"] = opts.origin ?? ORIGIN;
    const response = await app.request(
      `${ORIGIN}${path}`,
      {
        method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
        headers,
        ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
      },
      { ...getEnv(), ...opts.env },
    );
    const text = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // Corps non JSON.
    }
    return { status: response.status, json, headers: response.headers };
  }

  const cookieOf = (headers: Headers): string =>
    headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; ");

  async function signUp(email: string): Promise<{ cookie: string; userId: string }> {
    const response = await call("/api/auth/sign-up/email", {
      body: { name: "Test", email, password: "mot-de-passe-solide" },
    });
    expect(response.status).toBe(200);
    const cookie = cookieOf(response.headers);
    const me = await call("/api/v1/me", { cookie });
    return { cookie, userId: (me.json["user"] as { id: string }).id };
  }

  async function withTenant(email: string) {
    const account = await signUp(email);
    const created = await call("/api/v1/tenant", {
      cookie: account.cookie,
      body: { name: "Espace test", siteUrl: null },
    });
    expect(created.status).toBe(201);
    return { ...account, tenantId: (created.json["tenant"] as { id: string }).id };
  }

  async function addProduct(cookie: string): Promise<string> {
    const created = await call("/api/v1/products", { cookie, body: { url: PRODUCT_URL } });
    expect(created.status).toBe(201);
    return (created.json["product"] as { id: string }).id;
  }

  /** Termine les questions puis confirme le brief : les recommandations sont débloquées. */
  async function confirmProduct(cookie: string, productId: string): Promise<void> {
    const product = await call(`/api/v1/products/${productId}`, { cookie });
    let version = (product.json["product"] as { brief: { version: number } }).brief.version;
    const skipped = await call(`/api/v1/products/${productId}/brief`, {
      cookie,
      body: { action: "skip_remaining", baseVersion: version },
    });
    version = (skipped.json["brief"] as { version: number }).version;
    const confirmed = await call(`/api/v1/products/${productId}/brief`, {
      cookie,
      body: { action: "confirm", baseVersion: version },
    });
    expect((confirmed.json["brief"] as { state: string }).state).toBe("recommendations_allowed");
  }

  return { app, call, signUp, withTenant, addProduct, confirmProduct };
}
