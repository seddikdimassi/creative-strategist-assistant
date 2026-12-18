import type { McpErrorCode, McpGateway, McpResult } from "@jalgha/core";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { GrantProps } from "./env.js";

/**
 * Outils MCP V1, tous en lecture. Aucun outil ne prend d'espace en argument : l'espace vient du jeton
 * (fixé au consentement) et l'API revérifie l'appartenance à chaque appel.
 */

const ERROR_MESSAGES: Readonly<Record<McpErrorCode | "no_grant", string>> = {
  no_grant: "Autorisation absente ou invalide.",
  forbidden: "Accès refusé : ce compte n'appartient plus à cet espace. Reconnectez le client MCP.",
  not_found: "Introuvable dans cet espace.",
  invalid: "Paramètre invalide.",
};

function failure(code: McpErrorCode | "no_grant") {
  return { isError: true, content: [{ type: "text" as const, text: ERROR_MESSAGES[code] }] };
}

function success(data: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function reply<T extends object>(result: McpResult<T>) {
  return result.ok ? success(result.data as Record<string, unknown>) : failure(result.code);
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

export function createServer(data: McpGateway, grant: () => GrantProps | null): McpServer {
  const server = new McpServer({ name: "jalgha", version: "0.0.0" });

  /** Autorisation à présenter à l'API : l'utilisateur et l'espace du jeton, rien d'autre. */
  const withGrant = async <T extends object>(
    run: (g: { userId: string; tenantId: string }) => Promise<McpResult<T>>,
  ) => {
    const current = grant();
    if (!current) return failure("no_grant");
    return reply(await run({ userId: current.userId, tenantId: current.tenantId }));
  };

  server.registerTool(
    "ping",
    { description: "Vérifie que le serveur MCP jalgha répond.", annotations: READ_ONLY },
    () => ({ content: [{ type: "text", text: "pong" }] }),
  );

  server.registerTool(
    "whoami",
    {
      description:
        "Indique l'espace jalgha auquel ce client MCP est connecté. Lecture seule ; aucune donnée d'un autre espace n'est accessible.",
      annotations: READ_ONLY,
    },
    () => {
      const current = grant();
      if (!current) return failure("no_grant");
      return success({ tenant: { id: current.tenantId, name: current.tenantName } });
    },
  );

  server.registerTool(
    "get_brand_context",
    {
      description:
        "Contexte de la marque connectée : nom de l'espace et site déclaré. Lecture seule.",
      annotations: READ_ONLY,
    },
    () => withGrant((g) => data.brandContext(g)),
  );

  server.registerTool(
    "list_products",
    {
      description:
        "Liste les produits importés dans l'espace (50 au plus, les plus récents d'abord), avec l'état de leur brief. Lecture seule.",
      annotations: READ_ONLY,
    },
    () => withGrant((g) => data.listProducts(g)),
  );

  server.registerTool(
    "get_product_understanding",
    {
      description:
        "Product Understanding Brief d'un produit de l'espace. Chaque réponse porte son origine (page, client, inconnue) et son marquage : statut (fact, claim, inference, hypothesis, unknown), sources, date et confiance. Une réponse du client est une affirmation (claim), pas une preuve. Ne recommandez rien si recommendationsAllowed est faux.",
      inputSchema: z.strictObject({
        productId: z.uuid().describe("Identifiant du produit, tel que renvoyé par list_products."),
      }),
      annotations: READ_ONLY,
    },
    ({ productId }) => withGrant((g) => data.productUnderstanding(g, productId)),
  );

  return server;
}
