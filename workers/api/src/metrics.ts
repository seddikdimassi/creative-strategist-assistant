import type { TenantId } from "@jalgha/core";
import type { Hono } from "hono";
import { z } from "zod";
import { isAdmin } from "./admin-routes.js";
import { fail, isApiError, parseBody, type AppEnv } from "./http.js";

/**
 * Mesure du test (MVP §7) : brief confirmé, clic sur le contenu verrouillé, intention de payer.
 * L'intention de payer est une QUESTION posée honnêtement (« le paiement n'est pas encore ouvert ») :
 * aucun faux paiement, aucune fausse promesse.
 */
export const EVENT_KINDS = [
  "locked_content_click",
  "unlock_click",
  "pay_intent_yes",
  "pay_intent_no",
] as const;

const eventSchema = z.strictObject({
  kind: z.enum(EVENT_KINDS),
  productId: z.uuid().optional(),
  target: z
    .string()
    .regex(/^[a-z]+:[A-Za-z0-9-]{1,64}$/)
    .optional(),
});

export interface TestMetrics {
  readonly products: number;
  readonly productsWithConfirmedBrief: number;
  readonly productsWithPortfolio: number;
  readonly productsWithLockedClick: number;
  readonly productsUnlocked: number;
  readonly payIntentYes: number;
  readonly payIntentNo: number;
  /** Ratios entre 0 et 1, `null` quand le dénominateur est nul (jamais un chiffre inventé). */
  readonly rates: {
    readonly briefConfirmed: number | null;
    readonly lockedClick: number | null;
    readonly payIntent: number | null;
  };
}

const ratio = (part: number, total: number): number | null => (total === 0 ? null : part / total);

/** Indicateurs agrégés de tous les espaces (administrateur seulement). */
export async function computeMetrics(db: D1Database): Promise<TestMetrics> {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM product) AS products,
         (SELECT COUNT(DISTINCT product_id) FROM brief_version
           WHERE state IN ('confirmed', 'recommendations_allowed')) AS confirmed,
         (SELECT COUNT(DISTINCT product_id) FROM portfolio) AS with_portfolio,
         (SELECT COUNT(DISTINCT product_id) FROM product_event
           WHERE kind IN ('locked_content_click', 'unlock_click') AND product_id IS NOT NULL) AS locked_click,
         (SELECT COUNT(DISTINCT p.product_id) FROM portfolio p JOIN credit_ledger c
           ON c.tenant_id = p.tenant_id AND c.kind = 'capture' AND c.subject = 'unlock:portfolio:' || p.id) AS unlocked,
         (SELECT COUNT(DISTINCT user_id) FROM product_event WHERE kind = 'pay_intent_yes') AS pay_yes,
         (SELECT COUNT(DISTINCT user_id) FROM product_event WHERE kind = 'pay_intent_no') AS pay_no`,
    )
    .first<{
      products: number;
      confirmed: number;
      with_portfolio: number;
      locked_click: number;
      unlocked: number;
      pay_yes: number;
      pay_no: number;
    }>();
  const r = row ?? {
    products: 0,
    confirmed: 0,
    with_portfolio: 0,
    locked_click: 0,
    unlocked: 0,
    pay_yes: 0,
    pay_no: 0,
  };
  return {
    products: r.products,
    productsWithConfirmedBrief: r.confirmed,
    productsWithPortfolio: r.with_portfolio,
    productsWithLockedClick: r.locked_click,
    productsUnlocked: r.unlocked,
    payIntentYes: r.pay_yes,
    payIntentNo: r.pay_no,
    rates: {
      briefConfirmed: ratio(r.confirmed, r.products),
      lockedClick: ratio(r.locked_click, r.with_portfolio),
      payIntent: ratio(r.pay_yes, r.pay_yes + r.pay_no),
    },
  };
}

export function registerMetricsRoutes(app: Hono<AppEnv>): void {
  /** Enregistre un événement de l'espace de la session. Le produit doit appartenir à l'espace. */
  app.post("/api/v1/events", async (c) => {
    const tenant = c.get("tenant");
    if (!tenant)
      return fail(c, { status: 409, code: "no_tenant", message: "Créez d'abord votre espace." });
    const body = await parseBody(c, eventSchema);
    if (isApiError(body)) return fail(c, body);
    const result = await c.env.DB.prepare(
      `INSERT INTO product_event (id, tenant_id, product_id, user_id, kind, target, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
        WHERE ?3 IS NULL OR EXISTS (SELECT 1 FROM product WHERE tenant_id = ?2 AND id = ?3)`,
    )
      .bind(
        crypto.randomUUID(),
        tenant.id as TenantId,
        body.productId ?? null,
        c.get("user").id,
        body.kind,
        body.target ?? null,
        new Date().toISOString(),
      )
      .run();
    if (result.meta.changes === 0) {
      return fail(c, { status: 404, code: "not_found", message: "Introuvable." });
    }
    return c.json({ ok: true }, 201);
  });

  app.get("/api/v1/admin/metrics", async (c) => {
    if (!isAdmin(c.env, c.get("user").id)) {
      return fail(c, { status: 404, code: "not_found", message: "Introuvable." });
    }
    return c.json({ metrics: await computeMetrics(c.env.DB) });
  });
}
