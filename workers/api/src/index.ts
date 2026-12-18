import {
  allowRecommendations,
  answerQuestion,
  BRIEF_TOPICS,
  checkPublicHttpUrl,
  confirmBrief,
  extractProduct,
  skipQuestion,
  skipRemainingQuestions,
  startDiscovery,
  type DiscoveryError,
  type DiscoveryResult,
  type ProductBrief,
  type UrlRejection,
} from "@jalgha/core";
import { Hono } from "hono";
import { z } from "zod";
import type { LlmProvider } from "@jalgha/core";
import { isAdmin, registerAdminRoutes } from "./admin-routes.js";
import { getAuth, isAuthConfigured } from "./auth.js";
import { registerCreativeRoutes } from "./creative-routes.js";
import { isReviewer, registerLexiconRoutes } from "./lexicon-routes.js";
import { registerLibraryRoutes } from "./library-routes.js";
import { registerMetricsRoutes } from "./metrics.js";
import { fail, isApiError, parseBody, type ApiError, type AppEnv } from "./http.js";
import {
  createDohResolver,
  readPublicPage,
  type PageReaderDeps,
  type ReadPageError,
} from "./read-page.js";
import {
  appendBriefVersion,
  countProducts,
  createProduct,
  createTenant,
  deleteProduct,
  getProduct,
  getTenantForUser,
  listProducts,
  MAX_PRODUCTS_PER_TENANT,
  updateTenant,
} from "./store.js";

export type { Env } from "./env.js";

const URL_REJECTION_MESSAGES: Readonly<Record<UrlRejection, string>> = {
  invalid_url: "Cette adresse n'est pas une URL valide. Collez le lien complet de la page.",
  too_long: "Cette URL est trop longue. Collez le lien direct de la page.",
  scheme_not_allowed: "Seules les adresses http:// et https:// sont acceptées.",
  credentials_not_allowed: "L'URL ne doit contenir ni identifiant ni mot de passe.",
  port_not_allowed: "L'URL ne doit pas préciser de port. Utilisez l'adresse publique de la page.",
  ip_literal_not_allowed:
    "Les adresses IP ne sont pas acceptées. Utilisez le nom de domaine du site.",
  host_not_allowed: "Cette adresse n'est pas un site public.",
};

function describeReadError(error: ReadPageError): ApiError {
  switch (error.code) {
    case "url_rejected":
      return { status: 422, code: error.reason, message: URL_REJECTION_MESSAGES[error.reason] };
    case "redirect_rejected":
      return {
        status: 422,
        code: "redirect_rejected",
        message: "La page redirige vers une adresse non autorisée. Collez l'URL finale du produit.",
      };
    case "host_not_found":
      return {
        status: 422,
        code: "host_not_found",
        message: "Ce site est introuvable. Vérifiez l'orthographe du nom de domaine.",
      };
    case "private_address":
      return {
        status: 422,
        code: "private_address",
        message: "Cette adresse n'est pas un site public.",
      };
    case "dns_failed":
      return {
        status: 502,
        code: "dns_failed",
        message:
          "Impossible de vérifier l'adresse du site pour le moment. Réessayez dans un instant.",
      };
    case "too_many_redirects":
      return {
        status: 422,
        code: "too_many_redirects",
        message: "La page enchaîne trop de redirections. Collez l'URL finale du produit.",
      };
    case "access_denied":
      return {
        status: 502,
        code: "access_denied",
        message:
          "Le site refuse la lecture automatique de cette page (connexion requise ou protection anti-robot). Nous ne contournons pas ces protections.",
      };
    case "http_error":
      return {
        status: 502,
        code: "http_error",
        message: `Le site a répondu avec une erreur (${error.status}). Vérifiez que la page produit est bien en ligne.`,
      };
    case "not_html":
      return {
        status: 422,
        code: "not_html",
        message: "Cette adresse ne renvoie pas une page web. Collez le lien de la page produit.",
      };
    case "too_large":
      return {
        status: 422,
        code: "too_large",
        message: "Cette page est trop volumineuse pour être lue.",
      };
    case "timeout":
      return {
        status: 504,
        code: "timeout",
        message: "Le site met trop de temps à répondre. Réessayez plus tard.",
      };
    case "fetch_failed":
      return {
        status: 502,
        code: "fetch_failed",
        message: "Impossible de joindre le site. Vérifiez l'adresse et réessayez.",
      };
  }
}

const DISCOVERY_ERRORS: Readonly<Record<DiscoveryError, ApiError>> = {
  empty_answer: {
    status: 422,
    code: "empty_answer",
    message: "Écrivez une réponse, ou choisissez « Je ne sais pas ».",
  },
  answer_too_long: { status: 422, code: "answer_too_long", message: "Réponse trop longue." },
  unknown_topic: { status: 422, code: "unknown_topic", message: "Ce thème n'existe pas." },
  not_ready_for_confirmation: {
    status: 409,
    code: "not_ready_for_confirmation",
    message: "Répondez aux questions restantes ou terminez-les avant de confirmer.",
  },
  not_confirmed: {
    status: 409,
    code: "not_confirmed",
    message: "Le brief doit d'abord être confirmé.",
  },
  key_fields_missing: {
    status: 409,
    code: "key_fields_missing",
    message: "Il manque encore des champs clés du brief.",
  },
};

const NOT_FOUND: ApiError = {
  status: 404,
  code: "not_found",
  message: "Ce produit est introuvable.",
};
const NO_TENANT: ApiError = {
  status: 409,
  code: "no_tenant",
  message: "Créez d'abord votre espace.",
};

// Schémas stricts : tout champ inconnu est rejeté.
const tenantSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  siteUrl: z.string().trim().max(2048).nullable().optional(),
});
const productSchema = z.strictObject({ url: z.string().min(1).max(4096) });
const baseVersion = z.number().int().min(1);
const topic = z.enum(BRIEF_TOPICS);
const briefActionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("answer"),
    baseVersion,
    topic,
    answer: z.string().max(10_000),
  }),
  z.strictObject({ action: z.literal("skip"), baseVersion, topic }),
  z.strictObject({ action: z.literal("skip_remaining"), baseVersion }),
  z.strictObject({ action: z.literal("confirm"), baseVersion }),
]);
const idSchema = z.uuid();

/** Normalise l'URL du site de l'espace : vide = aucune, sinon URL HTTP(S) publique. */
function normalizeSiteUrl(input: string | null | undefined): string | null | ApiError {
  if (input === null || input === undefined || input === "") return null;
  const check = checkPublicHttpUrl(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  if (!check.ok) {
    return { status: 422, code: check.reason, message: URL_REJECTION_MESSAGES[check.reason] };
  }
  return check.url.href;
}

export function createApp(
  overrides: Partial<PageReaderDeps> & { readonly llm?: LlmProvider } = {},
): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.get("/health", (c) => c.json({ ok: true, service: "jalgha-api" }));

  // Sans configuration complète (base, secret, origine), l'API ne sert rien : échec fermé.
  app.use("/api/*", async (c, next) => {
    if (!isAuthConfigured(c.env ?? {})) {
      return fail(c, {
        status: 503,
        code: "not_configured",
        message: "Le service n'est pas encore configuré.",
      });
    }
    await next();
  });

  // Comptes : inscription, connexion, déconnexion, session, changement de mot de passe.
  app.on(["GET", "POST"], "/api/auth/*", async (c) => {
    if (c.req.method === "POST" && c.env.AUTH_LIMITER) {
      const key = c.req.header("cf-connecting-ip") ?? "unknown";
      const { success } = await c.env.AUTH_LIMITER.limit({ key });
      if (!success) {
        return fail(c, {
          status: 429,
          code: "rate_limited",
          message: "Trop de tentatives. Patientez une minute puis réessayez.",
        });
      }
    }
    return getAuth(c.env).handler(c.req.raw);
  });

  // Tout /api/v1 exige une session. L'espace (tenant) vient de la session, jamais de la requête.
  app.use("/api/v1/*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      // Anti-CSRF : une écriture doit venir de notre propre origine.
      if (c.req.header("origin") !== new URL(c.env.BETTER_AUTH_URL).origin) {
        return fail(c, {
          status: 403,
          code: "forbidden_origin",
          message: "Origine non autorisée.",
        });
      }
    }
    const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
    if (!session) {
      return fail(c, {
        status: 401,
        code: "unauthenticated",
        message: "Connectez-vous pour continuer.",
      });
    }
    const { id, name, email } = session.user;
    c.set("user", { id, name, email });
    c.set("tenant", await getTenantForUser(c.env.DB, id));
    await next();
  });

  app.get("/api/v1/me", (c) =>
    c.json({
      user: c.get("user"),
      tenant: c.get("tenant"),
      isAdmin: isAdmin(c.env, c.get("user").id),
      isReviewer: isReviewer(c.env, c.get("user").id),
    }),
  );

  app.post("/api/v1/tenant", async (c) => {
    const body = await parseBody(c, tenantSchema);
    if (isApiError(body)) return fail(c, body);
    const siteUrl = normalizeSiteUrl(body.siteUrl);
    if (isApiError(siteUrl)) return fail(c, siteUrl);
    const tenant = await createTenant(
      c.env.DB,
      c.get("user").id,
      { name: body.name, siteUrl },
      new Date().toISOString(),
    );
    if (!tenant) {
      return fail(c, { status: 409, code: "tenant_exists", message: "Vous avez déjà un espace." });
    }
    return c.json({ tenant }, 201);
  });

  app.patch("/api/v1/tenant", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const body = await parseBody(c, tenantSchema);
    if (isApiError(body)) return fail(c, body);
    const siteUrl = normalizeSiteUrl(body.siteUrl);
    if (isApiError(siteUrl)) return fail(c, siteUrl);
    const now = new Date().toISOString();
    await updateTenant(c.env.DB, tenant.id, { name: body.name, siteUrl }, now);
    return c.json({ tenant: { ...tenant, name: body.name, siteUrl, updatedAt: now } });
  });

  // « Mes travaux » : les produits de l'espace, avec l'état de leur brief.
  app.get("/api/v1/products", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    return c.json({ products: await listProducts(c.env.DB, tenant.id) });
  });

  /** Lit une URL produit publique (anti-SSRF), extrait ses données et crée le produit avec son brief v1. */
  app.post("/api/v1/products", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const user = c.get("user");

    if (c.env.READ_LIMITER) {
      const { success } = await c.env.READ_LIMITER.limit({ key: `user:${user.id}` });
      if (!success) {
        return fail(c, {
          status: 429,
          code: "rate_limited",
          message: "Trop de lectures en peu de temps. Patientez une minute puis réessayez.",
        });
      }
    }
    const body = await parseBody(c, productSchema);
    if (isApiError(body)) return fail(c, body);
    if ((await countProducts(c.env.DB, tenant.id)) >= MAX_PRODUCTS_PER_TENANT) {
      return fail(c, {
        status: 409,
        code: "product_limit",
        message: `Limite de ${MAX_PRODUCTS_PER_TENANT} produits atteinte. Supprimez-en un pour continuer.`,
      });
    }

    const fetcher = overrides.fetch ?? ((input, init) => fetch(input, init));
    const page = await readPublicPage(body.url, {
      fetch: fetcher,
      resolveHost: overrides.resolveHost ?? createDohResolver(fetcher),
    });
    if (!page.ok) return fail(c, describeReadError(page.error));

    const now = new Date().toISOString();
    const extraction = extractProduct(page.html, page.url, now);
    const brief = startDiscovery(extraction, now);
    const id = await createProduct(c.env.DB, tenant.id, user.id, extraction, brief, now);
    return c.json({ product: await getProduct(c.env.DB, tenant.id, id) }, 201);
  });

  app.get("/api/v1/products/:id", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const id = idSchema.safeParse(c.req.param("id"));
    const product = id.success ? await getProduct(c.env.DB, tenant.id, id.data) : null;
    return product ? c.json({ product }) : fail(c, NOT_FOUND);
  });

  /** Chat de découverte : chaque action produit une nouvelle version du brief (append-only). */
  app.post("/api/v1/products/:id/brief", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const id = idSchema.safeParse(c.req.param("id"));
    if (!id.success) return fail(c, NOT_FOUND);
    const body = await parseBody(c, briefActionSchema);
    if (isApiError(body)) return fail(c, body);

    const product = await getProduct(c.env.DB, tenant.id, id.data);
    if (!product) return fail(c, NOT_FOUND);
    const conflict = () =>
      c.json(
        {
          error: {
            code: "version_conflict",
            message:
              "Le brief a changé entre-temps. Il a été rechargé : vérifiez puis recommencez.",
          },
          brief: product.brief,
        },
        409,
      );
    if (product.brief.version !== body.baseVersion) return conflict();

    const now = new Date().toISOString();
    const current: ProductBrief = product.brief;
    let result: DiscoveryResult;
    switch (body.action) {
      case "answer":
        result = answerQuestion(current, body.topic, body.answer, now);
        break;
      case "skip":
        result = skipQuestion(current, body.topic, now);
        break;
      case "skip_remaining":
        result = { ok: true, brief: skipRemainingQuestions(current, now) };
        break;
      case "confirm": {
        const confirmed = confirmBrief(current, now);
        result = confirmed.ok ? allowRecommendations(confirmed.brief) : confirmed;
        break;
      }
    }
    if (!result.ok) return fail(c, DISCOVERY_ERRORS[result.error]);
    if (result.brief.version === current.version) return c.json({ brief: current });

    const saved = await appendBriefVersion(
      c.env.DB,
      tenant.id,
      id.data,
      c.get("user").id,
      result.brief,
      now,
    );
    if (!saved) {
      const latest = await getProduct(c.env.DB, tenant.id, id.data);
      return latest
        ? c.json(
            {
              error: { code: "version_conflict", message: "Le brief a changé entre-temps." },
              brief: latest.brief,
            },
            409,
          )
        : fail(c, NOT_FOUND);
    }
    return c.json({ brief: result.brief });
  });

  app.delete("/api/v1/products/:id", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const id = idSchema.safeParse(c.req.param("id"));
    const deleted = id.success && (await deleteProduct(c.env.DB, tenant.id, id.data));
    return deleted ? c.json({ ok: true }) : fail(c, NOT_FOUND);
  });

  registerCreativeRoutes(app, overrides.llm ? { llm: overrides.llm } : {});
  registerAdminRoutes(app);
  registerMetricsRoutes(app);
  registerLexiconRoutes(app);
  registerLibraryRoutes(app);

  return app;
}

export const app = createApp();

export default app;
