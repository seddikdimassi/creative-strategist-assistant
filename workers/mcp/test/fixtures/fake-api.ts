import { WorkerEntrypoint } from "cloudflare:workers";
import type { McpGrant } from "@jalgha/core";

/**
 * Fausse API pour les tests du MCP : la vraie passerelle est testée dans workers/api.
 * Elle renvoie l'autorisation reçue, pour vérifier que le MCP transmet celle du jeton et rien d'autre.
 */
const PRODUCT_A = "6f1c2b8e-0d4e-4c55-9a8e-1f2a3b4c5d6e";

const grants: McpGrant[] = [];

export class McpGateway extends WorkerEntrypoint {
  async brandContext(grant: McpGrant) {
    grants.push(grant);
    return { ok: true, data: { tenant: { id: grant.tenantId, name: "Fausse", siteUrl: null } } };
  }

  async listProducts(grant: McpGrant) {
    grants.push(grant);
    if (grant.tenantId === "tenant-retire") return { ok: false, code: "forbidden" };
    return { ok: true, data: { products: [] } };
  }

  async productUnderstanding(grant: McpGrant, productId: string) {
    grants.push(grant);
    if (grant.tenantId !== "tenant-a" || productId !== PRODUCT_A) {
      return { ok: false, code: "not_found" };
    }
    return {
      ok: true,
      data: {
        productId,
        url: "https://boutique.example/p",
        name: "Produit A",
        brief: {
          version: 3,
          state: "recommendations_allowed",
          confirmedVersion: 3,
          confirmedAt: "2026-12-06T00:00:00.000Z",
          updatedAt: "2026-12-06T00:00:00.000Z",
          recommendationsAllowed: true,
          entries: [],
        },
      },
    };
  }
}

export default {
  fetch(request: Request) {
    if (new URL(request.url).pathname === "/grants") return Response.json(grants);
    return new Response("not found", { status: 404 });
  },
};
