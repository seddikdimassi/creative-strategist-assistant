import { ADMIN_KINDS, validateAdminEntry, type AdminEntryError, type TenantId } from "@jalgha/core";
import type { Hono } from "hono";
import { z } from "zod";
import { addAdminEntry, getBalance, listLedger, listTenantsForAdmin } from "./credits-store.js";
import { fail, isApiError, parseBody, type ApiError, type AppEnv } from "./http.js";

/**
 * Administration minimale : espaces, crédits attribués à la main.
 * Un administrateur est désigné par son identifiant de compte (variable `ADMIN_USER_IDS`), jamais
 * par son e-mail : les e-mails ne sont pas encore vérifiés, n'importe qui pourrait s'inscrire avec
 * l'adresse d'un administrateur avant lui.
 */
export function adminUserIds(value: string | undefined): ReadonlySet<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => id !== ""),
  );
}

export const isAdmin = (env: { readonly ADMIN_USER_IDS?: string }, userId: string): boolean =>
  adminUserIds(env.ADMIN_USER_IDS).has(userId);

// Réponse identique à une route inexistante : l'administration ne se révèle pas.
const NOT_FOUND: ApiError = { status: 404, code: "not_found", message: "Introuvable." };

const ENTRY_ERRORS: Readonly<Record<AdminEntryError, string>> = {
  invalid_kind: "Type d'écriture non autorisé.",
  invalid_amount: "Montant invalide (entier, non nul, 10 000 au plus).",
  reason_required: "Le motif est obligatoire.",
  reason_too_long: "Motif trop long (300 caractères au plus).",
};

const entrySchema = z.strictObject({
  kind: z.enum(ADMIN_KINDS),
  amount: z.number().int(),
  reason: z.string().max(1000),
  idempotencyKey: z.uuid(),
});
const idSchema = z.uuid();

export function registerAdminRoutes(app: Hono<AppEnv>): void {
  app.use("/api/v1/admin/*", async (c, next) => {
    if (!isAdmin(c.env, c.get("user").id)) return fail(c, NOT_FOUND);
    await next();
  });

  app.get("/api/v1/admin/tenants", async (c) =>
    c.json({ tenants: await listTenantsForAdmin(c.env.DB) }),
  );

  app.get("/api/v1/admin/tenants/:id/credits", async (c) => {
    const id = idSchema.safeParse(c.req.param("id"));
    if (!id.success) return fail(c, NOT_FOUND);
    const tenantId = id.data as TenantId;
    const [balance, entries] = await Promise.all([
      getBalance(c.env.DB, tenantId),
      listLedger(c.env.DB, tenantId, 100),
    ]);
    return c.json({ balance, entries });
  });

  /** Écriture manuelle motivée : attribution, bonus, remboursement, ajustement. */
  app.post("/api/v1/admin/tenants/:id/credits", async (c) => {
    const id = idSchema.safeParse(c.req.param("id"));
    if (!id.success) return fail(c, NOT_FOUND);
    const body = await parseBody(c, entrySchema);
    if (isApiError(body)) return fail(c, body);
    const valid = validateAdminEntry(body);
    if (!valid.ok) {
      return fail(c, { status: 422, code: valid.error, message: ENTRY_ERRORS[valid.error] });
    }
    const tenantId = id.data as TenantId;
    const result = await addAdminEntry(
      c.env.DB,
      tenantId,
      {
        kind: valid.kind,
        amount: body.amount,
        reason: body.reason,
        idempotencyKey: body.idempotencyKey,
        actorUserId: c.get("user").id,
      },
      new Date().toISOString(),
    );
    if (!result.ok) {
      return fail(
        c,
        result.error === "insufficient_credits"
          ? {
              status: 422,
              code: "negative_balance",
              message: "Refusé : le solde deviendrait négatif, ou l'espace n'existe pas.",
            }
          : { status: 409, code: "idempotency_conflict", message: "Écriture déjà enregistrée." },
      );
    }
    return c.json({ entryId: result.entryId, balance: await getBalance(c.env.DB, tenantId) }, 201);
  });
}
