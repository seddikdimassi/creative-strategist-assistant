import type { CreativePortfolio, LlmUsage, TenantId } from "@jalgha/core";

/** Portefeuilles générés : append-only, toujours lus et écrits dans l'espace de la session. */

export interface StoredPortfolio {
  readonly id: string;
  readonly productId: string;
  readonly briefVersion: number;
  readonly portfolio: CreativePortfolio;
  readonly createdAt: string;
}

interface PortfolioRow {
  id: string;
  product_id: string;
  brief_version: number;
  portfolio: string;
  created_at: string;
}

const toStored = (row: PortfolioRow): StoredPortfolio => ({
  id: row.id,
  productId: row.product_id,
  briefVersion: row.brief_version,
  portfolio: JSON.parse(row.portfolio) as CreativePortfolio,
  createdAt: row.created_at,
});

const SELECT = `SELECT id, product_id, brief_version, portfolio, created_at FROM portfolio`;

export async function insertPortfolio(
  db: D1Database,
  tenantId: TenantId,
  input: {
    readonly productId: string;
    readonly userId: string;
    readonly portfolio: CreativePortfolio;
    readonly usage: LlmUsage;
    readonly idempotencyKey: string;
  },
  now: string,
): Promise<string | null> {
  const id = crypto.randomUUID();
  const { portfolio, usage } = input;
  try {
    // Le produit doit appartenir à l'espace : l'insertion passe par un SELECT filtré sur le tenant.
    const result = await db
      .prepare(
        `INSERT INTO portfolio (id, tenant_id, product_id, brief_version, provider, model, simulated,
                                prompt_version, portfolio, input_tokens, output_tokens,
                                cache_read_tokens, cache_write_tokens, idempotency_key, created_by, created_at)
         SELECT ?1, p.tenant_id, p.id, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16
           FROM product p WHERE p.tenant_id = ?2 AND p.id = ?3`,
      )
      .bind(
        id,
        tenantId,
        input.productId,
        portfolio.briefVersion,
        portfolio.meta.providerId,
        portfolio.meta.model,
        portfolio.meta.simulated ? 1 : 0,
        portfolio.meta.promptVersion,
        JSON.stringify(portfolio),
        usage.inputTokens,
        usage.outputTokens,
        usage.cacheReadTokens,
        usage.cacheWriteTokens,
        input.idempotencyKey,
        input.userId,
        now,
      )
      .run();
    return result.meta.changes > 0 ? id : null;
  } catch {
    // Clé d'idempotence déjà utilisée : la génération a déjà eu lieu.
    return null;
  }
}

export async function getLatestPortfolio(
  db: D1Database,
  tenantId: TenantId,
  productId: string,
): Promise<StoredPortfolio | null> {
  const row = await db
    .prepare(
      `${SELECT} WHERE tenant_id = ?1 AND product_id = ?2 ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .bind(tenantId, productId)
    .first<PortfolioRow>();
  return row ? toStored(row) : null;
}

export async function getPortfolioByKey(
  db: D1Database,
  tenantId: TenantId,
  idempotencyKey: string,
): Promise<StoredPortfolio | null> {
  const row = await db
    .prepare(`${SELECT} WHERE tenant_id = ?1 AND idempotency_key = ?2`)
    .bind(tenantId, idempotencyKey)
    .first<PortfolioRow>();
  return row ? toStored(row) : null;
}

export async function getPortfolio(
  db: D1Database,
  tenantId: TenantId,
  productId: string,
  portfolioId: string,
): Promise<StoredPortfolio | null> {
  const row = await db
    .prepare(`${SELECT} WHERE tenant_id = ?1 AND product_id = ?2 AND id = ?3`)
    .bind(tenantId, productId, portfolioId)
    .first<PortfolioRow>();
  return row ? toStored(row) : null;
}

export async function countPortfolios(
  db: D1Database,
  tenantId: TenantId,
  productId: string,
): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS total FROM portfolio WHERE tenant_id = ?1 AND product_id = ?2`)
    .bind(tenantId, productId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}
