import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp, type Env } from "../src/index.js";
import { createTestDb } from "./d1.js";

const ORIGIN = "http://localhost:5173";
const PRODUCT_URL = "https://www.boutique.example.tn/product/lampe-solaire";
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

let env: Env;
let dispose: () => Promise<void>;
const fetchPage = vi.fn(
  async () => new Response(PAGE, { headers: { "content-type": "text/html" } }),
);
const app = createApp({ fetch: fetchPage, resolveHost: async () => ["104.20.23.154"] });

beforeAll(async () => {
  const test = await createTestDb();
  dispose = test.dispose;
  env = {
    DB: test.db,
    BETTER_AUTH_SECRET: "s".repeat(16) + crypto.randomUUID(),
    BETTER_AUTH_URL: ORIGIN,
  };
});
afterAll(async () => {
  await dispose();
});

interface Call {
  readonly method?: string;
  readonly body?: unknown;
  readonly cookie?: string;
  readonly origin?: string | null;
  readonly env?: Partial<Env>;
}

async function call(path: string, options: Call = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.cookie) headers["cookie"] = options.cookie;
  if (options.origin !== null) headers["origin"] = options.origin ?? ORIGIN;
  const response = await app.request(
    `${ORIGIN}${path}`,
    {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers,
      ...(options.body === undefined
        ? {}
        : { body: typeof options.body === "string" ? options.body : JSON.stringify(options.body) }),
    },
    options.env ?? env,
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

async function signUp(email: string, password = "mot-de-passe-solide") {
  const response = await call("/api/auth/sign-up/email", {
    body: { name: "Seddik", email, password },
  });
  expect(response.status).toBe(200);
  const cookie = cookieOf(response.headers);
  expect(cookie).toContain("session_token");
  return cookie;
}

async function withTenant(email: string, name: string) {
  const cookie = await signUp(email);
  const created = await call("/api/v1/tenant", {
    cookie,
    body: { name, siteUrl: "mantoujna.net" },
  });
  expect(created.status).toBe(201);
  return cookie;
}

async function addProduct(cookie: string) {
  const created = await call("/api/v1/products", { cookie, body: { url: PRODUCT_URL } });
  expect(created.status).toBe(201);
  return created.json["product"] as { id: string; brief: { version: number } };
}

describe("configuration", () => {
  it("refuse de servir sans base, secret ou origine (échec fermé)", async () => {
    const response = await call("/api/auth/get-session", { env: {} });
    expect(response.status).toBe(503);
    expect(response.json).toMatchObject({ error: { code: "not_configured" } });
    const weak = await call("/api/auth/get-session", {
      env: { ...env, BETTER_AUTH_SECRET: "court" },
    });
    expect(weak.status).toBe(503);
  });
});

describe("comptes", () => {
  it("inscrit, connecte, lit la session et déconnecte", async () => {
    await signUp("compte@example.tn");

    const wrong = await call("/api/auth/sign-in/email", {
      body: { email: "compte@example.tn", password: "mauvais-mot-de-passe" },
    });
    expect(wrong.status).toBe(401);

    const signIn = await call("/api/auth/sign-in/email", {
      body: { email: "compte@example.tn", password: "mot-de-passe-solide" },
    });
    expect(signIn.status).toBe(200);
    const cookie = cookieOf(signIn.headers);

    const me = await call("/api/v1/me", { cookie });
    expect(me.status).toBe(200);
    expect(me.json).toMatchObject({ user: { email: "compte@example.tn" }, tenant: null });

    const signOut = await call("/api/auth/sign-out", { cookie, body: {} });
    expect(signOut.status).toBe(200);
    expect((await call("/api/v1/me", { cookie })).status).toBe(401);
  });

  it("refuse un mot de passe trop court et un e-mail déjà pris", async () => {
    const short = await call("/api/auth/sign-up/email", {
      body: { name: "A", email: "court@example.tn", password: "court" },
    });
    expect(short.status).toBe(400);
    await signUp("double@example.tn");
    const again = await call("/api/auth/sign-up/email", {
      body: { name: "A", email: "double@example.tn", password: "mot-de-passe-solide" },
    });
    expect(again.status).toBe(422);
  });

  it("ne stocke jamais le mot de passe en clair", async () => {
    await signUp("clair@example.tn", "secret-tres-reconnaissable");
    const { results } = await env.DB.prepare(`SELECT password FROM account`).all<{
      password: string;
    }>();
    expect(results.length).toBeGreaterThan(0);
    for (const row of results) {
      expect(row.password).toMatch(/^pbkdf2-sha256\$/);
      expect(row.password).not.toContain("reconnaissable");
    }
  });

  it("change le mot de passe avec l'ancien", async () => {
    const cookie = await signUp("change@example.tn");
    const changed = await call("/api/auth/change-password", {
      cookie,
      body: { currentPassword: "mot-de-passe-solide", newPassword: "nouveau-mot-de-passe" },
    });
    expect(changed.status).toBe(200);
    const signIn = await call("/api/auth/sign-in/email", {
      body: { email: "change@example.tn", password: "nouveau-mot-de-passe" },
    });
    expect(signIn.status).toBe(200);
  });

  it("limite les tentatives de connexion par adresse IP", async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const blocked = await call("/api/auth/sign-in/email", {
      body: { email: "x@example.tn", password: "y" },
      env: { ...env, AUTH_LIMITER: { limit } },
    });
    expect(blocked.status).toBe(429);
  });
});

describe("accès protégé", () => {
  it("exige une session", async () => {
    expect((await call("/api/v1/me")).status).toBe(401);
    expect((await call("/api/v1/products")).status).toBe(401);
  });

  it("refuse une écriture venant d'une autre origine (CSRF)", async () => {
    const cookie = await signUp("csrf@example.tn");
    const foreign = await call("/api/v1/tenant", {
      cookie,
      origin: "https://evil.example.com",
      body: { name: "X" },
    });
    expect(foreign.status).toBe(403);
    const missing = await call("/api/v1/tenant", { cookie, origin: null, body: { name: "X" } });
    expect(missing.status).toBe(403);
  });
});

describe("espace", () => {
  it("crée un seul espace par utilisateur et le modifie", async () => {
    const cookie = await signUp("espace@example.tn");
    expect((await call("/api/v1/products", { cookie })).json).toMatchObject({
      error: { code: "no_tenant" },
    });

    const created = await call("/api/v1/tenant", {
      cookie,
      body: { name: "Mantoujna", siteUrl: "mantoujna.net" },
    });
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({
      tenant: { name: "Mantoujna", siteUrl: "https://mantoujna.net/" },
    });
    expect((await call("/api/v1/tenant", { cookie, body: { name: "Deux" } })).status).toBe(409);

    const updated = await call("/api/v1/tenant", {
      cookie,
      method: "PATCH",
      body: { name: "Mantoujna TN", siteUrl: null },
    });
    expect(updated.json).toMatchObject({ tenant: { name: "Mantoujna TN", siteUrl: null } });
    expect((await call("/api/v1/me", { cookie })).json).toMatchObject({
      tenant: { name: "Mantoujna TN" },
    });
  });

  it("valide strictement les champs", async () => {
    const cookie = await signUp("strict@example.tn");
    for (const body of [{}, { name: "" }, { name: "X", inconnu: 1 }, "pas du json"]) {
      expect((await call("/api/v1/tenant", { cookie, body })).status).toBe(400);
    }
    const privateSite = await call("/api/v1/tenant", {
      cookie,
      body: { name: "X", siteUrl: "http://127.0.0.1" },
    });
    expect(privateSite.status).toBe(422);
  });
});

describe("mes travaux", () => {
  it("crée un produit depuis son URL, avec son brief v1, et le liste", async () => {
    const cookie = await withTenant("travaux@example.tn", "Boutique");
    const product = await addProduct(cookie);
    expect(product).toMatchObject({
      url: PRODUCT_URL,
      name: "Lampe solaire",
      extraction: { price: { value: { raw: "29", currency: "TND" } } },
      brief: { version: 1, state: "needs_clarification" },
    });

    const list = await call("/api/v1/products", { cookie });
    expect(list.json["products"]).toEqual([
      expect.objectContaining({
        id: product.id,
        name: "Lampe solaire",
        price: "29 TND",
        briefVersion: 1,
        briefState: "needs_clarification",
      }),
    ]);
  });

  it("refuse une URL privée sans requête sortante", async () => {
    const cookie = await withTenant("ssrf@example.tn", "Boutique");
    fetchPage.mockClear();
    const response = await call("/api/v1/products", {
      cookie,
      body: { url: "http://169.254.169.254/" },
    });
    expect(response.status).toBe(422);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("enregistre chaque étape du chat comme une nouvelle version, jusqu'à la confirmation", async () => {
    const cookie = await withTenant("brief@example.tn", "Boutique");
    const { id } = await addProduct(cookie);
    const step = (body: unknown) => call(`/api/v1/products/${id}/brief`, { cookie, body });

    const answered = await step({
      action: "answer",
      baseVersion: 1,
      topic: "audience",
      answer: "Familles",
    });
    expect(answered.json).toMatchObject({ brief: { version: 2 } });

    const premature = await step({ action: "confirm", baseVersion: 2 });
    expect(premature.status).toBe(409);
    expect(premature.json).toMatchObject({ error: { code: "not_ready_for_confirmation" } });

    expect((await step({ action: "skip_remaining", baseVersion: 2 })).json).toMatchObject({
      brief: { version: 3, state: "ready_for_confirmation" },
    });
    expect((await step({ action: "confirm", baseVersion: 3 })).json).toMatchObject({
      brief: { version: 4, state: "recommendations_allowed", confirmedVersion: 4 },
    });

    const reloaded = await call(`/api/v1/products/${id}`, { cookie });
    expect(reloaded.json).toMatchObject({
      product: { brief: { version: 4, state: "recommendations_allowed" } },
    });
    const { results } = await env.DB.prepare(
      `SELECT version FROM brief_version WHERE product_id = ?1 ORDER BY version`,
    )
      .bind(id)
      .all<{ version: number }>();
    expect(results.map((row) => row.version)).toEqual([1, 2, 3, 4]);
  });

  it("refuse une action basée sur une version périmée et renvoie le brief à jour", async () => {
    const cookie = await withTenant("conflit@example.tn", "Boutique");
    const { id } = await addProduct(cookie);
    const step = (body: unknown) => call(`/api/v1/products/${id}/brief`, { cookie, body });
    await step({ action: "skip", baseVersion: 1, topic: "audience" });
    const stale = await step({ action: "answer", baseVersion: 1, topic: "problem", answer: "x" });
    expect(stale.status).toBe(409);
    expect(stale.json).toMatchObject({
      error: { code: "version_conflict" },
      brief: { version: 2 },
    });
  });

  it("rejette une action de brief invalide", async () => {
    const cookie = await withTenant("action@example.tn", "Boutique");
    const { id } = await addProduct(cookie);
    for (const body of [
      { action: "answer", baseVersion: 1, topic: "inconnu", answer: "x" },
      { action: "detruire", baseVersion: 1 },
      { action: "confirm" },
      { action: "confirm", baseVersion: 1, extra: true },
    ]) {
      expect((await call(`/api/v1/products/${id}/brief`, { cookie, body })).status).toBe(400);
    }
  });

  it("supprime un produit", async () => {
    const cookie = await withTenant("suppr@example.tn", "Boutique");
    const { id } = await addProduct(cookie);
    expect((await call(`/api/v1/products/${id}`, { cookie, method: "DELETE" })).status).toBe(200);
    expect((await call(`/api/v1/products/${id}`, { cookie })).status).toBe(404);
    expect((await call("/api/v1/products", { cookie })).json["products"]).toEqual([]);
  });
});

describe("isolation entre espaces", () => {
  it("un utilisateur ne voit, ne modifie ni ne supprime jamais les produits d'un autre espace", async () => {
    const alice = await withTenant("alice@example.tn", "Marque A");
    const bob = await withTenant("bob@example.tn", "Marque B");
    const { id } = await addProduct(alice);

    expect((await call("/api/v1/products", { cookie: bob })).json["products"]).toEqual([]);
    expect((await call(`/api/v1/products/${id}`, { cookie: bob })).status).toBe(404);
    const write = await call(`/api/v1/products/${id}/brief`, {
      cookie: bob,
      body: { action: "answer", baseVersion: 1, topic: "audience", answer: "piratage" },
    });
    expect(write.status).toBe(404);
    expect((await call(`/api/v1/products/${id}`, { cookie: bob, method: "DELETE" })).status).toBe(
      404,
    );

    const intact = await call(`/api/v1/products/${id}`, { cookie: alice });
    expect(intact.json).toMatchObject({ product: { id, brief: { version: 1 } } });
    const { results } = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM brief_version WHERE product_id = ?1`,
    )
      .bind(id)
      .all<{ n: number }>();
    expect(results[0]?.n).toBe(1);
  });

  it("un identifiant de produit mal formé renvoie 404", async () => {
    const cookie = await withTenant("format@example.tn", "Boutique");
    expect((await call("/api/v1/products/pas-un-uuid", { cookie })).status).toBe(404);
  });
});
