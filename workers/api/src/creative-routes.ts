import {
  BRIEF_QUESTIONS,
  canGenerate,
  confirmForGeneration,
  CREDIT_COSTS,
  generatePortfolio,
  keyFieldProgress,
  portfolioView,
  type GenerationError,
  type LanguageContext,
  type LlmProvider,
  type ProductBrief,
  type TenantId,
} from "@jalgha/core";
import { clientTerms, tnDerja } from "@jalgha/language-packs";
import type { Hono } from "hono";
import { z } from "zod";
import {
  captureHold,
  getBalance,
  holdCredits,
  isSubjectPaid,
  listLedger,
  releaseHold,
  spendCredits,
} from "./credits-store.js";
import {
  fail,
  isApiError,
  parseBody,
  type ApiError,
  type AppContext,
  type AppEnv,
} from "./http.js";
import { validatedEntries } from "./lexicon-store.js";
import { getLlmProvider } from "./llm.js";
import {
  countPortfolios,
  getLatestPortfolio,
  getPortfolio,
  getPortfolioByKey,
  insertPortfolio,
  type StoredPortfolio,
} from "./portfolio-store.js";
import { appendBriefVersion, getProduct } from "./store.js";

/** Contexte de langue du pack tn-derja. Les termes validés viendront du lexique relu par des natifs. */
export function tnDerjaContext(
  approvedTerms: LanguageContext["approvedTerms"] = [],
): LanguageContext {
  return {
    packId: tnDerja.id,
    languageName: "Derja tunisienne (arabe dialectal parlé en Tunisie)",
    scripts: tnDerja.scripts,
    registers: tnDerja.registers,
    approvedTerms,
    taboos: tnDerja.culturalTaboos,
  };
}

/** Termes du lexique transmis au modèle : borne la taille de l'invite. */
const MAX_LEXICON_TERMS = 200;

const NOT_FOUND: ApiError = { status: 404, code: "not_found", message: "Introuvable." };
const NO_TENANT: ApiError = {
  status: 409,
  code: "no_tenant",
  message: "Créez d'abord votre espace.",
};

const GENERATION_ERRORS: Readonly<Record<GenerationError, ApiError>> = {
  brief_not_confirmed: {
    status: 409,
    code: "brief_not_confirmed",
    message: "Confirmez d'abord le brief produit : les recommandations viennent après.",
  },
  not_configured: {
    status: 503,
    code: "generation_not_configured",
    message: "La génération n'est pas encore activée. Aucun crédit n'a été débité.",
  },
  refused: {
    status: 422,
    code: "generation_refused",
    message:
      "Le modèle a refusé de générer pour ce brief. Vérifiez qu'il ne contient pas de promesse de santé. Aucun crédit n'a été débité.",
  },
  rate_limited: {
    status: 429,
    code: "rate_limited",
    message:
      "Trop de générations en cours. Réessayez dans une minute. Aucun crédit n'a été débité.",
  },
  truncated: {
    status: 502,
    code: "generation_failed",
    message: "La génération a échoué. Aucun crédit n'a été débité : réessayez.",
  },
  invalid_output: {
    status: 502,
    code: "generation_failed",
    message: "La génération a échoué. Aucun crédit n'a été débité : réessayez.",
  },
  empty_portfolio: {
    status: 502,
    code: "generation_failed",
    message: "La génération n'a rien produit d'exploitable. Aucun crédit n'a été débité.",
  },
  provider_error: {
    status: 502,
    code: "generation_failed",
    message: "Le service de génération ne répond pas. Aucun crédit n'a été débité : réessayez.",
  },
};

/** Champs clés encore inconnus : nommés, pour que le client sache quoi renseigner. */
const keyFieldsMissing = (brief: ProductBrief): ApiError => ({
  status: 409,
  code: "key_fields_missing",
  message: `Il manque encore des champs clés du brief : ${keyFieldProgress(brief)
    .missing.map((topic) => BRIEF_QUESTIONS[topic].label)
    .join(", ")}.`,
});

const VERSION_CONFLICT: ApiError = {
  status: 409,
  code: "version_conflict",
  message: "Le brief a changé entre-temps. Rechargez la page puis recommencez.",
};

const insufficient = (available: number, needed: number): ApiError => ({
  status: 402,
  code: "insufficient_credits",
  message: `Crédits insuffisants : ${needed} nécessaire${needed > 1 ? "s" : ""}, ${available} disponible${available > 1 ? "s" : ""}. Les crédits sont attribués par notre équipe pendant le test.`,
});

const keySchema = z.strictObject({ idempotencyKey: z.uuid() });
const idSchema = z.uuid();

const unlockSubject = (portfolioId: string): string => `unlock:portfolio:${portfolioId}`;

async function present(
  c: AppContext,
  tenantId: TenantId,
  stored: StoredPortfolio,
  currentBriefVersion: number,
) {
  const unlocked = await isSubjectPaid(c.env.DB, tenantId, unlockSubject(stored.id));
  return {
    id: stored.id,
    createdAt: stored.createdAt,
    /** Le brief a changé depuis la génération : le portefeuille ne reflète plus la dernière version. */
    stale: stored.briefVersion !== currentBriefVersion,
    view: portfolioView(stored.portfolio, unlocked ? "unlocked" : "free"),
  };
}

export function registerCreativeRoutes(
  app: Hono<AppEnv>,
  deps: { readonly llm?: LlmProvider } = {},
): void {
  const providerFor = (c: AppContext): LlmProvider => deps.llm ?? getLlmProvider(c.env);

  /** Portefeuille le plus récent du produit (vue freemium ou débloquée) et ce que coûte la suite. */
  app.get("/api/v1/products/:id/portfolio", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const id = idSchema.safeParse(c.req.param("id"));
    const product = id.success ? await getProduct(c.env.DB, tenant.id, id.data) : null;
    if (!product) return fail(c, NOT_FOUND);
    const [stored, count, balance] = await Promise.all([
      getLatestPortfolio(c.env.DB, tenant.id, product.id),
      countPortfolios(c.env.DB, tenant.id, product.id),
      getBalance(c.env.DB, tenant.id),
    ]);
    return c.json({
      portfolio: stored ? await present(c, tenant.id, stored, product.brief.version) : null,
      canGenerate: canGenerate(product.brief),
      generationCost: count === 0 ? 0 : CREDIT_COSTS.regenerate_portfolio,
      unlockCost: CREDIT_COSTS.unlock_portfolio,
      balance,
      simulated: providerFor(c).simulated,
    });
  });

  /**
   * Génère un portefeuille. La première génération d'un produit est gratuite ; les suivantes réservent
   * des crédits AVANT l'appel (hold), capturés au succès, relâchés en échec.
   */
  app.post("/api/v1/products/:id/portfolio", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const user = c.get("user");
    const id = idSchema.safeParse(c.req.param("id"));
    if (!id.success) return fail(c, NOT_FOUND);
    const body = await parseBody(c, keySchema);
    if (isApiError(body)) return fail(c, body);

    const product = await getProduct(c.env.DB, tenant.id, id.data);
    if (!product) return fail(c, NOT_FOUND);

    // Même demande rejouée (double clic, nouvel essai réseau) : même résultat, aucun nouveau débit.
    const replay = await getPortfolioByKey(c.env.DB, tenant.id, body.idempotencyKey);
    if (replay) {
      if (replay.productId !== product.id) return fail(c, NOT_FOUND);
      return c.json({ portfolio: await present(c, tenant.id, replay, product.brief.version) });
    }
    if (!canGenerate(product.brief)) return fail(c, keyFieldsMissing(product.brief));

    if (c.env.READ_LIMITER) {
      const { success } = await c.env.READ_LIMITER.limit({ key: `generate:${user.id}` });
      if (!success) return fail(c, GENERATION_ERRORS.rate_limited);
    }

    const now = new Date().toISOString();
    // « Générer » vaut confirmation : le brief est confirmé tel qu'il est, dans une nouvelle version
    // enregistrée sans étape à part (aucune si le brief est déjà confirmé et inchangé).
    const confirmed = confirmForGeneration(product.brief, now);
    if (!confirmed.ok) return fail(c, keyFieldsMissing(product.brief));
    const brief = confirmed.brief;
    if (
      brief.version !== product.brief.version &&
      !(await appendBriefVersion(c.env.DB, tenant.id, product.id, user.id, brief, now))
    ) {
      return fail(c, VERSION_CONFLICT);
    }
    const cost =
      (await countPortfolios(c.env.DB, tenant.id, product.id)) === 0
        ? 0
        : CREDIT_COSTS.regenerate_portfolio;
    let holdId: string | null = null;
    if (cost > 0) {
      const hold = await holdCredits(
        c.env.DB,
        tenant.id,
        {
          amount: cost,
          subject: `generate:product:${product.id}`,
          idempotencyKey: `generate:${body.idempotencyKey}`,
          actorUserId: user.id,
        },
        now,
      );
      if (!hold.ok) {
        if (hold.error === "insufficient_credits") {
          return fail(c, insufficient((await getBalance(c.env.DB, tenant.id)).available, cost));
        }
        return fail(c, {
          status: 409,
          code: "duplicate_request",
          message: "Demande déjà en cours.",
        });
      }
      holdId = hold.entryId;
    }

    const release = async () => {
      if (holdId) await releaseHold(c.env.DB, tenant.id, holdId, new Date().toISOString());
    };

    const result = await generatePortfolio({
      brief,
      // Seules les entrées validées par un relecteur natif, de provenance servable aux clients.
      language: tnDerjaContext(
        clientTerms(tnDerja, await validatedEntries(c.env.DB, tnDerja.id, MAX_LEXICON_TERMS)),
      ),
      provider: providerFor(c),
      now,
    });
    if (!result.ok) {
      await release();
      // Journal sans contenu client : code d'erreur et détail technique seulement.
      console.error(
        JSON.stringify({
          event: "generation_failed",
          error: result.error,
          detail: result.detail ?? null,
        }),
      );
      return fail(c, GENERATION_ERRORS[result.error]);
    }

    const portfolioId = await insertPortfolio(
      c.env.DB,
      tenant.id,
      {
        productId: product.id,
        userId: user.id,
        portfolio: result.portfolio,
        usage: result.usage,
        idempotencyKey: body.idempotencyKey,
      },
      now,
    );
    if (!portfolioId) {
      await release();
      const raced = await getPortfolioByKey(c.env.DB, tenant.id, body.idempotencyKey);
      return raced
        ? c.json({ portfolio: await present(c, tenant.id, raced, brief.version) })
        : fail(c, NOT_FOUND);
    }
    if (holdId) await captureHold(c.env.DB, tenant.id, holdId, new Date().toISOString());

    const stored = await getPortfolio(c.env.DB, tenant.id, product.id, portfolioId);
    if (!stored) return fail(c, NOT_FOUND);
    return c.json({ portfolio: await present(c, tenant.id, stored, brief.version) }, 201);
  });

  /** Débloque le portefeuille complet contre des crédits (une seule fois par portefeuille). */
  app.post("/api/v1/products/:id/portfolio/:portfolioId/unlock", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const productId = idSchema.safeParse(c.req.param("id"));
    const portfolioId = idSchema.safeParse(c.req.param("portfolioId"));
    if (!productId.success || !portfolioId.success) return fail(c, NOT_FOUND);
    const body = await parseBody(c, keySchema);
    if (isApiError(body)) return fail(c, body);

    const product = await getProduct(c.env.DB, tenant.id, productId.data);
    const stored = product
      ? await getPortfolio(c.env.DB, tenant.id, product.id, portfolioId.data)
      : null;
    if (!product || !stored) return fail(c, NOT_FOUND);

    const cost = CREDIT_COSTS.unlock_portfolio;
    const spent = await spendCredits(
      c.env.DB,
      tenant.id,
      {
        amount: cost,
        subject: unlockSubject(stored.id),
        idempotencyKey: `unlock:${body.idempotencyKey}`,
        actorUserId: c.get("user").id,
      },
      new Date().toISOString(),
    );
    if (!spent.ok && spent.error === "insufficient_credits") {
      return fail(c, insufficient((await getBalance(c.env.DB, tenant.id)).available, cost));
    }
    if (!spent.ok && spent.error !== "already_paid") {
      return fail(c, { status: 409, code: "duplicate_request", message: "Demande déjà traitée." });
    }
    return c.json({
      portfolio: await present(c, tenant.id, stored, product.brief.version),
      balance: await getBalance(c.env.DB, tenant.id),
    });
  });

  /** Solde et historique des crédits de l'espace. */
  app.get("/api/v1/credits", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant) return fail(c, NO_TENANT);
    const [balance, entries] = await Promise.all([
      getBalance(c.env.DB, tenant.id),
      listLedger(c.env.DB, tenant.id),
    ]);
    return c.json({
      balance,
      costs: CREDIT_COSTS,
      entries: entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        amount: entry.amount,
        delta: entry.delta,
        subject: entry.subject,
        reason: entry.reason,
        createdAt: entry.createdAt,
      })),
    });
  });
}
