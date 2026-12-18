import {
  deltaOf,
  type AdminKind,
  type Balance,
  type LedgerEntry,
  type LedgerKind,
  type TenantId,
} from "@jalgha/core";

/**
 * Ledger de crédits sur D1. Chaque débit est un INSERT … SELECT … WHERE solde suffisant :
 * D1 sérialise les écritures, la vérification et l'insertion sont donc atomiques.
 * Les index uniques (idempotence, règlement unique d'un hold, déblocage unique) empêchent le double débit.
 */

interface LedgerRow {
  id: string;
  tenant_id: string;
  kind: LedgerKind;
  amount: number;
  delta: number;
  ref_entry_id: string | null;
  subject: string | null;
  idempotency_key: string;
  reason: string | null;
  actor_user_id: string | null;
  created_at: string;
}

const toEntry = (row: LedgerRow): LedgerEntry => ({
  id: row.id,
  tenantId: row.tenant_id,
  kind: row.kind,
  amount: row.amount,
  delta: row.delta,
  refEntryId: row.ref_entry_id,
  subject: row.subject,
  idempotencyKey: row.idempotency_key,
  reason: row.reason,
  actorUserId: row.actor_user_id,
  createdAt: row.created_at,
});

const COLUMNS = `id, tenant_id, kind, amount, delta, ref_entry_id, subject, idempotency_key, reason, actor_user_id, created_at`;
const AVAILABLE = `(SELECT COALESCE(SUM(delta), 0) FROM credit_ledger WHERE tenant_id = ?2)`;

export async function getBalance(db: D1Database, tenantId: TenantId): Promise<Balance> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(delta), 0) AS available,
              COALESCE(SUM(CASE WHEN kind = 'hold' AND NOT EXISTS (
                SELECT 1 FROM credit_ledger s WHERE s.ref_entry_id = credit_ledger.id
              ) THEN amount ELSE 0 END), 0) AS held
         FROM credit_ledger WHERE tenant_id = ?1`,
    )
    .bind(tenantId)
    .first<{ available: number; held: number }>();
  return { available: row?.available ?? 0, held: row?.held ?? 0 };
}

export async function listLedger(
  db: D1Database,
  tenantId: TenantId,
  limit = 50,
): Promise<LedgerEntry[]> {
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM credit_ledger WHERE tenant_id = ?1
        ORDER BY created_at DESC, rowid DESC LIMIT ?2`,
    )
    .bind(tenantId, limit)
    .all<LedgerRow>();
  return results.map(toEntry);
}

async function findByKey(
  db: D1Database,
  tenantId: TenantId,
  idempotencyKey: string,
): Promise<LedgerEntry | null> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM credit_ledger WHERE tenant_id = ?1 AND idempotency_key = ?2`)
    .bind(tenantId, idempotencyKey)
    .first<LedgerRow>();
  return row ? toEntry(row) : null;
}

export type DebitResult =
  | { readonly ok: true; readonly entryId: string; readonly replayed: boolean }
  | {
      readonly ok: false;
      readonly error: "insufficient_credits" | "idempotency_conflict" | "already_settled";
    };

const isConstraintError = (error: unknown): boolean =>
  error instanceof Error && /constraint/i.test(error.message);

/** Réserve des crédits avant un travail payant. Refuse si le solde disponible est insuffisant. */
export async function holdCredits(
  db: D1Database,
  tenantId: TenantId,
  input: {
    readonly amount: number;
    readonly subject: string;
    readonly idempotencyKey: string;
    readonly actorUserId: string;
  },
  now: string,
): Promise<DebitResult> {
  const id = crypto.randomUUID();
  try {
    const result = await db
      .prepare(
        `INSERT INTO credit_ledger (${COLUMNS})
         SELECT ?1, ?2, 'hold', ?3, ?4, NULL, ?5, ?6, NULL, ?7, ?8
          WHERE ${AVAILABLE} >= ?3`,
      )
      .bind(
        id,
        tenantId,
        input.amount,
        deltaOf("hold", input.amount),
        input.subject,
        input.idempotencyKey,
        input.actorUserId,
        now,
      )
      .run();
    if (result.meta.changes === 0) return { ok: false, error: "insufficient_credits" };
    return { ok: true, entryId: id, replayed: false };
  } catch (error) {
    if (!isConstraintError(error)) throw error;
    // Même clé déjà utilisée : on rejoue la réponse si c'est la même demande.
    const existing = await findByKey(db, tenantId, input.idempotencyKey);
    if (
      existing?.kind === "hold" &&
      existing.subject === input.subject &&
      existing.amount === input.amount
    ) {
      return { ok: true, entryId: existing.id, replayed: true };
    }
    return { ok: false, error: "idempotency_conflict" };
  }
}

/** Capture (succès) ou relâche (échec) un hold. Un hold ne se règle qu'une fois. */
async function settleHold(
  db: D1Database,
  tenantId: TenantId,
  holdId: string,
  kind: "capture" | "release",
  now: string,
): Promise<DebitResult> {
  const id = crypto.randomUUID();
  try {
    const result = await db
      .prepare(
        `INSERT INTO credit_ledger (${COLUMNS})
         SELECT ?1, h.tenant_id, ?4, h.amount, ${kind === "capture" ? "0" : "h.amount"}, h.id, h.subject,
                ?5, NULL, h.actor_user_id, ?6
           FROM credit_ledger h
          WHERE h.id = ?3 AND h.tenant_id = ?2 AND h.kind = 'hold'`,
      )
      .bind(id, tenantId, holdId, kind, `${kind}:${holdId}`, now)
      .run();
    if (result.meta.changes === 0) return { ok: false, error: "already_settled" };
    return { ok: true, entryId: id, replayed: false };
  } catch (error) {
    if (!isConstraintError(error)) throw error;
    return { ok: false, error: "already_settled" };
  }
}

export const captureHold = (db: D1Database, tenantId: TenantId, holdId: string, now: string) =>
  settleHold(db, tenantId, holdId, "capture", now);
export const releaseHold = (db: D1Database, tenantId: TenantId, holdId: string, now: string) =>
  settleHold(db, tenantId, holdId, "release", now);

/**
 * Dépense immédiate (hold + capture dans une même transaction), pour un déblocage.
 * L'index `credit_ledger_unlock_once` refuse un second paiement du même objet `unlock:*`.
 */
export async function spendCredits(
  db: D1Database,
  tenantId: TenantId,
  input: {
    readonly amount: number;
    readonly subject: string;
    readonly idempotencyKey: string;
    readonly actorUserId: string;
  },
  now: string,
): Promise<DebitResult | { readonly ok: false; readonly error: "already_paid" }> {
  if (await isSubjectPaid(db, tenantId, input.subject)) return { ok: false, error: "already_paid" };
  const holdId = crypto.randomUUID();
  const captureId = crypto.randomUUID();
  try {
    const [hold] = await db.batch([
      db
        .prepare(
          `INSERT INTO credit_ledger (${COLUMNS})
           SELECT ?1, ?2, 'hold', ?3, ?4, NULL, ?5, ?6, NULL, ?7, ?8
            WHERE ${AVAILABLE} >= ?3`,
        )
        .bind(
          holdId,
          tenantId,
          input.amount,
          deltaOf("hold", input.amount),
          input.subject,
          input.idempotencyKey,
          input.actorUserId,
          now,
        ),
      db
        .prepare(
          `INSERT INTO credit_ledger (${COLUMNS})
           SELECT ?1, h.tenant_id, 'capture', h.amount, 0, h.id, h.subject, ?4, NULL, h.actor_user_id, ?5
             FROM credit_ledger h WHERE h.id = ?3 AND h.tenant_id = ?2`,
        )
        .bind(captureId, tenantId, holdId, `capture:${holdId}`, now),
    ]);
    if (!hold || hold.meta.changes === 0) return { ok: false, error: "insufficient_credits" };
    return { ok: true, entryId: captureId, replayed: false };
  } catch (error) {
    if (!isConstraintError(error)) throw error;
    // Transaction annulée : soit la même demande rejouée, soit un paiement concurrent du même objet.
    if (await isSubjectPaid(db, tenantId, input.subject)) {
      const existing = await findByKey(db, tenantId, input.idempotencyKey);
      return existing?.subject === input.subject
        ? { ok: true, entryId: existing.id, replayed: true }
        : { ok: false, error: "already_paid" };
    }
    return { ok: false, error: "idempotency_conflict" };
  }
}

/** Vrai si une capture existe pour cet objet (ex. portefeuille débloqué). */
export async function isSubjectPaid(
  db: D1Database,
  tenantId: TenantId,
  subject: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS paid FROM credit_ledger WHERE tenant_id = ?1 AND kind = 'capture' AND subject = ?2 LIMIT 1`,
    )
    .bind(tenantId, subject)
    .first<{ paid: number }>();
  return row !== null;
}

/**
 * Écriture manuelle d'un administrateur (attribution, bonus, remboursement, ajustement), motivée.
 * Un ajustement négatif ne peut pas rendre le solde négatif.
 */
export async function addAdminEntry(
  db: D1Database,
  tenantId: TenantId,
  input: {
    readonly kind: AdminKind;
    readonly amount: number;
    readonly reason: string;
    readonly idempotencyKey: string;
    readonly actorUserId: string;
  },
  now: string,
): Promise<DebitResult> {
  const id = crypto.randomUUID();
  const delta = deltaOf(input.kind, input.amount);
  try {
    const result = await db
      .prepare(
        `INSERT INTO credit_ledger (${COLUMNS})
         SELECT ?1, t.id, ?3, ?4, ?5, NULL, NULL, ?6, ?7, ?8, ?9
           FROM tenant t
          WHERE t.id = ?2 AND ${AVAILABLE} + ?5 >= 0`,
      )
      .bind(
        id,
        tenantId,
        input.kind,
        input.amount,
        delta,
        input.idempotencyKey,
        input.reason.trim(),
        input.actorUserId,
        now,
      )
      .run();
    if (result.meta.changes === 0) return { ok: false, error: "insufficient_credits" };
    return { ok: true, entryId: id, replayed: false };
  } catch (error) {
    if (!isConstraintError(error)) throw error;
    const existing = await findByKey(db, tenantId, input.idempotencyKey);
    return existing?.kind === input.kind && existing.amount === input.amount
      ? { ok: true, entryId: existing.id, replayed: true }
      : { ok: false, error: "idempotency_conflict" };
  }
}

export interface TenantOverview {
  readonly id: TenantId;
  readonly name: string;
  readonly siteUrl: string | null;
  readonly ownerEmail: string | null;
  readonly createdAt: string;
  readonly products: number;
  readonly available: number;
}

/** Vue administrateur : tous les espaces, avec leur solde. Réservé aux administrateurs. */
export async function listTenantsForAdmin(db: D1Database): Promise<TenantOverview[]> {
  const { results } = await db
    .prepare(
      `SELECT t.id, t.name, t.site_url, t.created_at,
              (SELECT u.email FROM tenant_member m JOIN "user" u ON u.id = m.user_id
                WHERE m.tenant_id = t.id AND m.role = 'owner' LIMIT 1) AS owner_email,
              (SELECT COUNT(*) FROM product p WHERE p.tenant_id = t.id) AS products,
              (SELECT COALESCE(SUM(delta), 0) FROM credit_ledger c WHERE c.tenant_id = t.id) AS available
         FROM tenant t ORDER BY t.created_at DESC LIMIT 500`,
    )
    .all<{
      id: string;
      name: string;
      site_url: string | null;
      created_at: string;
      owner_email: string | null;
      products: number;
      available: number;
    }>();
  return results.map((row) => ({
    id: row.id as TenantId,
    name: row.name,
    siteUrl: row.site_url,
    ownerEmail: row.owner_email,
    createdAt: row.created_at,
    products: row.products,
    available: row.available,
  }));
}
