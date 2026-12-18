import {
  MCP_MAX_PRODUCTS,
  presentBrief,
  type McpBrandContext,
  type McpGateway,
  type McpGrant,
  type McpProductItem,
  type McpProductUnderstanding,
  type McpResult,
  type TenantId,
} from "@jalgha/core";
import { z } from "zod";
import { getProduct, getTenantForUser, listProducts, type Tenant } from "./store.js";

/**
 * Lectures servies au serveur MCP (RPC par service binding, voir `worker.ts`).
 * Chaque appel revérifie que l'utilisateur appartient TOUJOURS à l'espace du jeton : un membre retiré
 * perd l'accès aussitôt, même avec un jeton encore valide.
 */

const grantSchema = z.strictObject({ userId: z.string().min(1), tenantId: z.string().min(1) });
const idSchema = z.uuid();

const FORBIDDEN = { ok: false, code: "forbidden" } as const;
const NOT_FOUND = { ok: false, code: "not_found" } as const;
const INVALID = { ok: false, code: "invalid" } as const;

async function tenantOf(db: D1Database, grant: unknown): Promise<Tenant | null> {
  const parsed = grantSchema.safeParse(grant);
  if (!parsed.success) return null;
  const tenant = await getTenantForUser(db, parsed.data.userId);
  return tenant && tenant.id === parsed.data.tenantId ? tenant : null;
}

export function createMcpGateway(db: D1Database): McpGateway {
  return {
    async brandContext(grant: McpGrant): Promise<McpResult<McpBrandContext>> {
      const tenant = await tenantOf(db, grant);
      if (!tenant) return FORBIDDEN;
      return {
        ok: true,
        data: { tenant: { id: tenant.id, name: tenant.name, siteUrl: tenant.siteUrl } },
      };
    },

    async listProducts(grant: McpGrant) {
      const tenant = await tenantOf(db, grant);
      if (!tenant) return FORBIDDEN;
      const products: McpProductItem[] = (await listProducts(db, tenant.id))
        .slice(0, MCP_MAX_PRODUCTS)
        .map((product) => ({
          id: product.id,
          url: product.url,
          name: product.name,
          briefVersion: product.briefVersion,
          briefState: product.briefState,
          updatedAt: product.updatedAt,
        }));
      return { ok: true, data: { products } };
    },

    async productUnderstanding(
      grant: McpGrant,
      productId: string,
    ): Promise<McpResult<McpProductUnderstanding>> {
      const tenant = await tenantOf(db, grant);
      if (!tenant) return FORBIDDEN;
      const id = idSchema.safeParse(productId);
      if (!id.success) return INVALID;
      const product = await getProduct(db, tenant.id as TenantId, id.data);
      if (!product) return NOT_FOUND;
      return {
        ok: true,
        data: {
          productId: product.id,
          url: product.url,
          name: product.name,
          brief: presentBrief(product.brief),
        },
      };
    },
  };
}
