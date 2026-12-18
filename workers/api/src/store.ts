import type { ProductBrief, ProductExtraction, TenantId } from "@jalgha/core";

/**
 * Accès D1. Règle absolue : toute lecture ou écriture métier prend un `TenantId` et filtre dessus.
 * Aucune fonction ne lit un produit ou un brief à partir de son seul identifiant.
 */

export interface Tenant {
  readonly id: TenantId;
  readonly name: string;
  readonly siteUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductSummary {
  readonly id: string;
  readonly url: string;
  readonly name: string | null;
  readonly image: string | null;
  readonly price: string | null;
  readonly briefVersion: number;
  readonly briefState: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductDetail {
  readonly id: string;
  readonly url: string;
  readonly name: string | null;
  readonly extraction: ProductExtraction;
  readonly brief: ProductBrief;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface TenantRow {
  id: string;
  name: string;
  site_url: string | null;
  created_at: string;
  updated_at: string;
}

const toTenant = (row: TenantRow): Tenant => ({
  id: row.id as TenantId,
  name: row.name,
  siteUrl: row.site_url,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const MAX_PRODUCTS_PER_TENANT = 200;

/** L'espace de l'utilisateur : seule porte d'entrée vers un `TenantId`, dérivé de la session. */
export async function getTenantForUser(db: D1Database, userId: string): Promise<Tenant | null> {
  const row = await db
    .prepare(
      `SELECT t.id, t.name, t.site_url, t.created_at, t.updated_at
         FROM tenant t JOIN tenant_member m ON m.tenant_id = t.id
        WHERE m.user_id = ?1`,
    )
    .bind(userId)
    .first<TenantRow>();
  return row ? toTenant(row) : null;
}

/** Crée l'espace de l'utilisateur. Renvoie `null` s'il en a déjà un (index unique sur le membre). */
export async function createTenant(
  db: D1Database,
  userId: string,
  input: { readonly name: string; readonly siteUrl: string | null },
  now: string,
): Promise<Tenant | null> {
  if (await getTenantForUser(db, userId)) return null;
  const id = crypto.randomUUID();
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO tenant (id, name, site_url, created_by, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
        )
        .bind(id, input.name, input.siteUrl, userId, now),
      db
        .prepare(
          `INSERT INTO tenant_member (tenant_id, user_id, role, created_at)
           VALUES (?1, ?2, 'owner', ?3)`,
        )
        .bind(id, userId, now),
    ]);
  } catch {
    // Création concurrente : l'index unique a refusé le second espace.
    return null;
  }
  return {
    id: id as TenantId,
    name: input.name,
    siteUrl: input.siteUrl,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateTenant(
  db: D1Database,
  tenantId: TenantId,
  input: { readonly name: string; readonly siteUrl: string | null },
  now: string,
): Promise<void> {
  await db
    .prepare(`UPDATE tenant SET name = ?2, site_url = ?3, updated_at = ?4 WHERE id = ?1`)
    .bind(tenantId, input.name, input.siteUrl, now)
    .run();
}

export async function countProducts(db: D1Database, tenantId: TenantId): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS total FROM product WHERE tenant_id = ?1`)
    .bind(tenantId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

export async function listProducts(db: D1Database, tenantId: TenantId): Promise<ProductSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.url, p.name, p.created_at, p.updated_at,
              json_extract(p.extraction, '$.images.value[0]') AS image,
              json_extract(p.extraction, '$.price.value.raw') AS price_raw,
              json_extract(p.extraction, '$.price.value.currency') AS price_currency,
              b.version AS brief_version, b.state AS brief_state
         FROM product p
         JOIN brief_version b ON b.product_id = p.id AND b.tenant_id = p.tenant_id
        WHERE p.tenant_id = ?1
          AND b.version = (SELECT MAX(v.version) FROM brief_version v
                            WHERE v.product_id = p.id AND v.tenant_id = p.tenant_id)
        ORDER BY p.updated_at DESC
        LIMIT ?2`,
    )
    .bind(tenantId, MAX_PRODUCTS_PER_TENANT)
    .all<{
      id: string;
      url: string;
      name: string | null;
      created_at: string;
      updated_at: string;
      image: string | null;
      price_raw: string | null;
      price_currency: string | null;
      brief_version: number;
      brief_state: string;
    }>();
  return results.map((row) => ({
    id: row.id,
    url: row.url,
    name: row.name,
    image: row.image,
    price:
      row.price_raw === null
        ? null
        : row.price_currency === null
          ? String(row.price_raw)
          : `${row.price_raw} ${row.price_currency}`,
    briefVersion: row.brief_version,
    briefState: row.brief_state,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/** Crée le produit et la version 1 de son brief, de façon atomique. */
export async function createProduct(
  db: D1Database,
  tenantId: TenantId,
  userId: string,
  extraction: ProductExtraction,
  brief: ProductBrief,
  now: string,
): Promise<string> {
  const id = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        `INSERT INTO product (id, tenant_id, url, name, extraction, created_by, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`,
      )
      .bind(
        id,
        tenantId,
        extraction.url,
        extraction.name.value,
        JSON.stringify(extraction),
        userId,
        now,
      ),
    db
      .prepare(
        `INSERT INTO brief_version (id, tenant_id, product_id, version, state, brief, created_by, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(
        crypto.randomUUID(),
        tenantId,
        id,
        brief.version,
        brief.state,
        JSON.stringify(brief),
        userId,
        now,
      ),
  ]);
  return id;
}

export async function getProduct(
  db: D1Database,
  tenantId: TenantId,
  productId: string,
): Promise<ProductDetail | null> {
  const row = await db
    .prepare(
      `SELECT p.id, p.url, p.name, p.extraction, p.created_at, p.updated_at, b.brief
         FROM product p
         JOIN brief_version b ON b.product_id = p.id AND b.tenant_id = p.tenant_id
        WHERE p.tenant_id = ?1 AND p.id = ?2
        ORDER BY b.version DESC
        LIMIT 1`,
    )
    .bind(tenantId, productId)
    .first<{
      id: string;
      url: string;
      name: string | null;
      extraction: string;
      created_at: string;
      updated_at: string;
      brief: string;
    }>();
  if (!row) return null;
  return {
    id: row.id,
    url: row.url,
    name: row.name,
    extraction: JSON.parse(row.extraction) as ProductExtraction,
    brief: JSON.parse(row.brief) as ProductBrief,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Ajoute une version du brief (append-only) et met à jour le nom du produit.
 * Renvoie `false` si cette version existe déjà (modification concurrente).
 */
export async function appendBriefVersion(
  db: D1Database,
  tenantId: TenantId,
  productId: string,
  userId: string,
  brief: ProductBrief,
  now: string,
): Promise<boolean> {
  const name = brief.entries.find((entry) => entry.topic === "product")?.answer.value ?? null;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO brief_version (id, tenant_id, product_id, version, state, brief, created_by, created_at)
           SELECT ?1, p.tenant_id, p.id, ?4, ?5, ?6, ?7, ?8
             FROM product p WHERE p.tenant_id = ?2 AND p.id = ?3`,
        )
        .bind(
          crypto.randomUUID(),
          tenantId,
          productId,
          brief.version,
          brief.state,
          JSON.stringify(brief),
          userId,
          now,
        ),
      db
        .prepare(
          `UPDATE product SET name = COALESCE(?3, name), updated_at = ?4
            WHERE tenant_id = ?1 AND id = ?2`,
        )
        .bind(tenantId, productId, name, now),
    ]);
    return true;
  } catch {
    return false;
  }
}

/** Supprime un produit de l'espace (et ses versions de brief, par cascade). Renvoie `false` s'il n'existe pas. */
export async function deleteProduct(
  db: D1Database,
  tenantId: TenantId,
  productId: string,
): Promise<boolean> {
  const result = await db
    .prepare(`DELETE FROM product WHERE tenant_id = ?1 AND id = ?2`)
    .bind(tenantId, productId)
    .run();
  return result.meta.changes > 0;
}
