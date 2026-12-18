import { WorkerEntrypoint } from "cloudflare:workers";
import type { McpGrant } from "@jalgha/core";
import type { Env } from "./env.js";
import app from "./index.js";
import { createMcpGateway } from "./mcp-gateway.js";

/**
 * Point d'entrée du Worker API. Séparé de `index.ts` pour que les tests (Node) n'importent pas
 * `cloudflare:workers`.
 *  - `default` : l'API HTTP, relayée par le site ;
 *  - `McpGateway` : méthodes RPC réservées au serveur MCP. Une entrée RPC n'est joignable que par
 *    un service binding déclaré, jamais par HTTP depuis Internet.
 */
export class McpGateway extends WorkerEntrypoint<Env> {
  brandContext(grant: McpGrant) {
    return createMcpGateway(this.env.DB).brandContext(grant);
  }

  listProducts(grant: McpGrant) {
    return createMcpGateway(this.env.DB).listProducts(grant);
  }

  productUnderstanding(grant: McpGrant, productId: string) {
    return createMcpGateway(this.env.DB).productUnderstanding(grant, productId);
  }
}

export default app;
