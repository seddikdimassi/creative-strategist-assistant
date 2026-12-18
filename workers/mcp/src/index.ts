import {
  OAuthProvider,
  insufficientScope,
  type OAuthResourceContext,
} from "@cloudflare/workers-oauth-provider";
import { createMcpHandler, getMcpAuthContext } from "agents/mcp";
import { handleAuthorize } from "./authorize.js";
import { type Env, type GrantProps, READ_SCOPE, grantPropsSchema, publicOrigin } from "./env.js";
import { createServer } from "./tools.js";

export type { Env } from "./env.js";

/** Tenant de l'appel en cours, tel que le consentement l'a fixé. `null` si le contexte est absent ou invalide. */
function grantedTenant(): GrantProps | null {
  const parsed = grantPropsSchema.safeParse(getMcpAuthContext()?.props);
  return parsed.success ? parsed.data : null;
}

/** `/mcp` : atteint seulement avec un jeton valide pour cette ressource. La portée est vérifiée ici. */
const apiHandler = {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { auth } = ctx as unknown as OAuthResourceContext<GrantProps>;
    if (!auth.scope.includes(READ_SCOPE)) {
      return Promise.resolve(insufficientScope(auth, [READ_SCOPE]));
    }
    // Serveur sans état, créé par requête : il ne garde rien d'un appel (ni d'un espace) à l'autre.
    const mcp = createMcpHandler(() => createServer(env.DATA, grantedTenant), { route: "/mcp" });
    return mcp(request, env, ctx);
  },
};

/** Tout le reste : la page d'autorisation, sinon 404. Découverte, jetons et enregistrement sont servis par la bibliothèque. */
const defaultHandler = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = publicOrigin(env);
    if (!origin) return new Response("Service non configuré.", { status: 503 });
    if (new URL(request.url).pathname === "/oauth/authorize") {
      return handleAuthorize(request, env, origin);
    }
    return new Response("Introuvable.", { status: 404 });
  },
};

/** Durées courtes pendant le test : une heure par jeton d'accès, sept jours au plus après le consentement (durée fixe, même si l'accès est renouvelé). */
const ACCESS_TOKEN_TTL = 60 * 60;
const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60;

export function createProvider(origin: string): OAuthProvider<Env> {
  return new OAuthProvider<Env>({
    apiRoute: "/mcp",
    apiHandler,
    defaultHandler,
    authorizeEndpoint: "/oauth/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: [READ_SCOPE],
    requiredScopes: [READ_SCOPE],
    resourceMetadata: {
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      resource_name: "jalgha MCP",
    },
    accessTokenTTL: ACCESS_TOKEN_TTL,
    refreshTokenTTL: REFRESH_TOKEN_TTL,
  });
}

const providers = new Map<string, OAuthProvider<Env>>();

export default {
  fetch(request, env, ctx) {
    const origin = publicOrigin(env);
    // Échec fermé : sans origine canonique ni stockage, aucun jeton ne peut être émis ni vérifié.
    if (!origin || !env.OAUTH_KV) {
      return new Response("Service non configuré.", { status: 503 });
    }
    let provider = providers.get(origin);
    if (!provider) {
      provider = createProvider(origin);
      providers.set(origin, provider);
    }
    return provider.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
