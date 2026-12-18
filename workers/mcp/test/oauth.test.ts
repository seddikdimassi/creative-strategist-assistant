import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { unstable_startWorker } from "wrangler";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Parcours OAuth complet dans workerd (le vrai runtime), avec un KV local en mémoire et une API simulée.
 * Aucune ressource Cloudflare n'est utilisée.
 */

const PORT = 8798;
const ORIGIN = `http://localhost:${PORT}`;
const REDIRECT_URI = "http://127.0.0.1:9999/callback";

/** Sessions simulées du site : cookie → réponse de `GET /api/v1/me`. */
const ACCOUNTS: Record<string, unknown> = {
  alice: {
    user: { id: "user-alice", email: "alice@example.test", name: "Alice" },
    tenant: { id: "tenant-a", name: "Boutique A" },
  },
  bob: {
    user: { id: "user-bob", email: "bob@example.test", name: "Bob" },
    tenant: { id: "tenant-b", name: "Boutique B" },
  },
  retire: {
    user: { id: "user-retire", email: "retire@example.test", name: "Retiré" },
    tenant: { id: "tenant-retire", name: "Ancien espace" },
  },
  carol: { user: { id: "user-carol", email: "carol@example.test", name: "Carol" }, tenant: null },
};

const apiCalls: string[] = [];

async function fakeApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  apiCalls.push(`${request.method} ${url.pathname}`);
  if (url.pathname !== "/api/v1/me") return new Response("not found", { status: 404 });
  const session = /(?:^|;\s*)session=([a-z]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
  const account = session ? ACCOUNTS[session] : undefined;
  if (!account) return Response.json({ error: { code: "unauthenticated" } }, { status: 401 });
  return Response.json({ ...(account as object), isAdmin: false, isReviewer: false });
}

type Worker = Awaited<ReturnType<typeof unstable_startWorker>>;
let worker: Worker;
let fakeData: Worker;
/** Même valeur que dans la fausse API (qui ne peut pas être importée ici : elle vise workerd). */
const PRODUCT_A = "6f1c2b8e-0d4e-4c55-9a8e-1f2a3b4c5d6e";
const FAKE_API = "jalgha-mcp-test-fake-api";
/** Registre de Workers locaux propre au test : la vraie API éventuellement lancée n'y figure pas. */
const REGISTRY = mkdtempSync(join(tmpdir(), "jalgha-mcp-registry-"));

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  return (await worker.fetch(`${ORIGIN}${path}`, {
    redirect: "manual",
    ...init,
  } as never)) as unknown as Response;
}

beforeAll(async () => {
  fakeData = await unstable_startWorker({
    name: FAKE_API,
    entrypoint: fileURLToPath(new URL("./fixtures/fake-api.ts", import.meta.url)),
    compatibilityDate: "2026-12-01",
    dev: {
      server: { port: 0 },
      inspector: false,
      watch: false,
      persist: false,
      logLevel: "none",
      registry: REGISTRY,
    },
  } as never);
  await fakeData.ready;
  worker = await unstable_startWorker({
    config: fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)),
    bindings: {
      API: { type: "fetcher", fetcher: fakeApi as never },
      DATA: { type: "service", service: FAKE_API, entrypoint: "McpGateway" },
      MCP_PUBLIC_ORIGIN: { type: "plain_text", value: ORIGIN },
      SITE_URL: { type: "plain_text", value: "http://localhost:5173" },
    },
    dev: {
      server: { hostname: "localhost", port: PORT },
      inspector: false,
      watch: false,
      persist: false,
      logLevel: "none",
      registry: REGISTRY,
    },
  } as never);
  await worker.ready;
}, 60_000);

afterAll(async () => {
  await worker?.dispose();
  await fakeData?.dispose();
  rmSync(REGISTRY, { recursive: true, force: true });
});

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

async function register(name = "Client <b>test</b>"): Promise<string> {
  const response = await call("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: name,
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  expect(response.status).toBe(201);
  const body = (await response.json()) as { client_id: string };
  return body.client_id;
}

function authorizeUrl(clientId: string, challenge: string, state = "etat-123"): string {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: "mcp:read",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: `${ORIGIN}/mcp`,
  });
  return `/oauth/authorize?${query}`;
}

function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

/** Ouvre la page de consentement : renvoie le HTML, le handle et les cookies de liaison au navigateur. */
async function openConsent(clientId: string, challenge: string, session: string) {
  const response = await call(authorizeUrl(clientId, challenge), {
    headers: { cookie: `session=${session}` },
  });
  const html = await response.text();
  const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1] ?? "";
  return { response, html, handle, cookies: cookiesFrom(response) };
}

async function decide(
  session: string,
  consent: { handle: string; cookies: string },
  decision: "approve" | "deny",
  scopes: readonly string[] = ["mcp:read"],
) {
  const form = new URLSearchParams({ handle: consent.handle, decision });
  for (const scope of scopes) form.append("scope", scope);
  return call("/oauth/authorize", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      cookie: `session=${session}; ${consent.cookies}`,
      origin: ORIGIN,
    },
    body: form.toString(),
  });
}

async function exchange(clientId: string, code: string, verifier: string) {
  return call("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
      resource: `${ORIGIN}/mcp`,
    }).toString(),
  });
}

/** Parcours complet pour un compte : renvoie un jeton d'accès. */
async function tokenFor(session: string): Promise<string> {
  const clientId = await register();
  const { verifier, challenge } = pkce();
  const consent = await openConsent(clientId, challenge, session);
  expect(consent.response.status).toBe(200);
  const approved = await decide(session, consent, "approve");
  expect(approved.status).toBe(302);
  const location = new URL(approved.headers.get("location") ?? "");
  const code = location.searchParams.get("code") ?? "";
  const tokens = await exchange(clientId, code, verifier);
  expect(tokens.status).toBe(200);
  return ((await tokens.json()) as { access_token: string }).access_token;
}

/** Lit une réponse MCP, en JSON ou en flux SSE. */
async function rpcResult(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  const json = text.trimStart().startsWith("{")
    ? text
    : text
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .at(-1);
  return JSON.parse(json ?? "{}") as Record<string, unknown>;
}

async function mcp(token: string | null, body: unknown): Promise<Response> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (token) headers["authorization"] = `Bearer ${token}`;
  return call("/mcp", { method: "POST", headers, body: JSON.stringify(body) });
}

async function whoami(token: string) {
  return callTool(token, "whoami");
}

async function callTool(token: string, name: string, args: Record<string, unknown> = {}) {
  const init = await mcp(token, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "0" },
    },
  });
  expect(init.status).toBe(200);
  await init.text();
  const response = await mcp(token, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name, arguments: args },
  });
  expect(response.status).toBe(200);
  return rpcResult(response);
}

describe("découverte OAuth", () => {
  it("refuse /mcp sans jeton et indique où trouver l'autorisation", async () => {
    const response = await mcp(null, { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(response.status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
    expect(challenge).toContain('scope="mcp:read"');
  });

  it("refuse un jeton inventé", async () => {
    const response = await mcp("user:grant:secret-invente", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(response.status).toBe(401);
  });

  it("publie les métadonnées de la ressource et du serveur d'autorisation", async () => {
    const resource = (await (
      await call("/.well-known/oauth-protected-resource/mcp")
    ).json()) as Record<string, unknown>;
    expect(resource["resource"]).toBe(`${ORIGIN}/mcp`);
    expect(resource["authorization_servers"]).toEqual([ORIGIN]);

    const server = (await (await call("/.well-known/oauth-authorization-server")).json()) as Record<
      string,
      unknown
    >;
    expect(server["issuer"]).toBe(ORIGIN);
    expect(server["authorization_endpoint"]).toBe(`${ORIGIN}/oauth/authorize`);
    expect(server["token_endpoint"]).toBe(`${ORIGIN}/oauth/token`);
    expect(server["registration_endpoint"]).toBe(`${ORIGIN}/oauth/register`);
    expect(server["code_challenge_methods_supported"]).toEqual(["S256"]);
    expect(server["scopes_supported"]).toEqual(["mcp:read"]);
  });

  it("ne sert rien d'autre", async () => {
    expect((await call("/admin")).status).toBe(404);
  });
});

describe("page d'autorisation", () => {
  it("demande de se connecter quand il n'y a pas de session, sans rien enregistrer", async () => {
    const clientId = await register();
    const consent = await openConsent(clientId, pkce().challenge, "inconnu");
    expect(consent.response.status).toBe(401);
    expect(consent.html).toContain("Connectez-vous");
    expect(consent.handle).toBe("");
  });

  it("exige un espace", async () => {
    const clientId = await register();
    const consent = await openConsent(clientId, pkce().challenge, "carol");
    expect(consent.response.status).toBe(403);
    expect(consent.handle).toBe("");
  });

  it("échappe le nom choisi par le client et montre compte, espace, destination et avertissement local", async () => {
    const clientId = await register();
    const consent = await openConsent(clientId, pkce().challenge, "alice");
    expect(consent.response.status).toBe(200);
    expect(consent.html).not.toContain("<b>test</b>");
    expect(consent.html).toContain("Client &#60;b&#62;test&#60;/b&#62;");
    expect(consent.html).toContain("son nom n'est pas vérifié");
    expect(consent.html).toContain("alice@example.test");
    expect(consent.html).toContain("Boutique A");
    expect(consent.html).toContain("127.0.0.1");
    expect(consent.html).toContain("application de votre ordinateur");
    expect(consent.response.headers.get("cache-control")).toBe("no-store");
    expect(consent.response.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
  });

  it("refuse une redirection non enregistrée sans y renvoyer le navigateur", async () => {
    const clientId = await register();
    const url = authorizeUrl(clientId, pkce().challenge).replace(
      encodeURIComponent(REDIRECT_URI),
      encodeURIComponent("https://attaquant.example/cb"),
    );
    const response = await call(url, { headers: { cookie: "session=alice" } });
    expect(response.status).toBe(400);
    expect(response.headers.get("location")).toBeNull();
  });

  it("renvoie access_denied au client quand l'utilisateur refuse", async () => {
    const clientId = await register();
    const consent = await openConsent(clientId, pkce().challenge, "alice");
    const denied = await decide("alice", consent, "deny");
    expect(denied.status).toBe(302);
    const location = new URL(denied.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe(REDIRECT_URI);
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("state")).toBe("etat-123");
    expect(location.searchParams.get("code")).toBeNull();
  });

  it("n'accepte un consentement qu'une fois, et seulement depuis le navigateur qui l'a ouvert", async () => {
    const clientId = await register();
    const consent = await openConsent(clientId, pkce().challenge, "alice");
    const elsewhere = await decide("alice", { handle: consent.handle, cookies: "" }, "approve");
    expect(elsewhere.status).toBe(400);
    expect((await decide("alice", consent, "approve")).status).toBe(302);
    expect((await decide("alice", consent, "approve")).status).toBe(400);
  });

  it("ne délivre rien si la session a disparu au moment d'autoriser", async () => {
    const clientId = await register();
    const consent = await openConsent(clientId, pkce().challenge, "alice");
    const response = await decide("inconnu", consent, "approve");
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
  });
});

describe("jetons et isolation", () => {
  it("refuse l'échange sans le bon vérificateur PKCE", async () => {
    const clientId = await register();
    const { challenge } = pkce();
    const consent = await openConsent(clientId, challenge, "alice");
    const approved = await decide("alice", consent, "approve");
    const code = new URL(approved.headers.get("location") ?? "").searchParams.get("code") ?? "";
    const tokens = await exchange(clientId, code, pkce().verifier);
    expect(tokens.status).toBe(400);
    expect(((await tokens.json()) as { error: string }).error).toBe("invalid_grant");
  });

  it("chaque jeton ne voit que l'espace de celui qui l'a accordé", async () => {
    const alice = await tokenFor("alice");
    const bob = await tokenFor("bob");

    const forAlice = (await whoami(alice))["result"] as Record<string, unknown>;
    expect(forAlice["structuredContent"]).toEqual({
      tenant: { id: "tenant-a", name: "Boutique A" },
    });
    const forBob = (await whoami(bob))["result"] as Record<string, unknown>;
    expect(forBob["structuredContent"]).toEqual({
      tenant: { id: "tenant-b", name: "Boutique B" },
    });
    expect(JSON.stringify(forAlice)).not.toContain("tenant-b");
  });

  it("refuse /mcp à un jeton qui n'a pas la portée de lecture", async () => {
    const clientId = await register();
    const { verifier, challenge } = pkce();
    const consent = await openConsent(clientId, challenge, "alice");
    const approved = await decide("alice", consent, "approve", []);
    expect(approved.status).toBe(302);
    const code = new URL(approved.headers.get("location") ?? "").searchParams.get("code") ?? "";
    const tokens = await exchange(clientId, code, verifier);
    expect(tokens.status).toBe(200);
    const { access_token, scope } = (await tokens.json()) as {
      access_token: string;
      scope: string;
    };
    expect(scope).toBe("");
    const response = await mcp(access_token, { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  });

  it("n'appelle l'API que pour lire la session", () => {
    expect(apiCalls.length).toBeGreaterThan(0);
    expect(new Set(apiCalls)).toEqual(new Set(["GET /api/v1/me"]));
  });
});

describe("outils de données", () => {
  const result = (response: Record<string, unknown>) =>
    response["result"] as { isError?: boolean; structuredContent?: unknown };

  it("transmet à l'API l'espace du jeton, jamais un espace fourni par le client", async () => {
    const alice = await tokenFor("alice");
    const brand = result(await callTool(alice, "get_brand_context"));
    expect(brand.structuredContent).toEqual({
      tenant: { id: "tenant-a", name: "Fausse", siteUrl: null },
    });

    // Un argument inconnu (tentative de choisir l'espace) est refusé, pas ignoré.
    const forged = await callTool(alice, "get_product_understanding", {
      productId: PRODUCT_A,
      tenantId: "tenant-b",
    });
    expect(JSON.stringify(forged)).not.toContain("Produit A");

    const grants = (await (
      (await fakeData.fetch("http://fake/grants")) as unknown as Response
    ).json()) as Array<Record<string, unknown>>;
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants) {
      expect(Object.keys(grant).sort()).toEqual(["tenantId", "userId"]);
    }
    expect(grants.at(-1)).toEqual({ userId: "user-alice", tenantId: "tenant-a" });
  });

  it("lit le brief d'un produit de l'espace, et pas celui d'un autre", async () => {
    const alice = await tokenFor("alice");
    const own = result(
      await callTool(alice, "get_product_understanding", { productId: PRODUCT_A }),
    );
    expect(own.isError).toBeFalsy();
    expect(own.structuredContent).toMatchObject({ productId: PRODUCT_A, name: "Produit A" });

    const bob = await tokenFor("bob");
    const other = result(
      await callTool(bob, "get_product_understanding", { productId: PRODUCT_A }),
    );
    expect(other.isError).toBe(true);
    expect(JSON.stringify(other)).not.toContain("Produit A");
  });

  it("refuse un identifiant de produit mal formé", async () => {
    const alice = await tokenFor("alice");
    const response = await callTool(alice, "get_product_understanding", { productId: "1 OR 1=1" });
    expect(JSON.stringify(response)).toMatch(/isError|error/);
    expect(JSON.stringify(response)).not.toContain("Produit A");
  });

  it("répercute un refus de l'API (membre retiré de l'espace)", async () => {
    const token = await tokenFor("retire");
    const list = result(await callTool(token, "list_products"));
    expect(list.isError).toBe(true);
    expect(JSON.stringify(list)).toContain("n'appartient plus");
  });

  it("annonce des outils en lecture seule, sans argument d'espace", async () => {
    const alice = await tokenFor("alice");
    const response = await rpcResult(
      await mcp(alice, { jsonrpc: "2.0", id: 9, method: "tools/list" }),
    );
    const tools = (response["result"] as { tools: Array<Record<string, unknown>> }).tools;
    expect(tools.map((tool) => tool["name"]).sort()).toEqual([
      "get_brand_context",
      "get_product_understanding",
      "list_products",
      "ping",
      "whoami",
    ]);
    for (const tool of tools) {
      expect((tool["annotations"] as Record<string, unknown>)["readOnlyHint"]).toBe(true);
      expect(JSON.stringify(tool["inputSchema"] ?? {})).not.toContain("tenant");
    }
  });
});
