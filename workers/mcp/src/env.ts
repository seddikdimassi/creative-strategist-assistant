import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { McpGateway } from "@jalgha/core";
import { z } from "zod";

/** Bindings du serveur MCP. Aucun n'existe sur Cloudflare tant que Seddik n'a pas autorisé leur création. */
export interface Env {
  /** Stockage OAuth (clients, autorisations, jetons hachés). KV local uniquement pour l'instant. */
  readonly OAUTH_KV: KVNamespace;
  /** API jalgha, par service binding : sert à reconnaître la session du site (cookie first-party). */
  readonly API: Fetcher;
  /** Lectures de données : RPC vers l'entrée `McpGateway` de l'API, qui revérifie l'espace à chaque appel. */
  readonly DATA: McpGateway;
  /** Origine publique du serveur (émetteur OAuth et ressource `${origine}/mcp`). */
  readonly MCP_PUBLIC_ORIGIN?: string;
  /** Page de connexion du site, si elle n'est pas servie par la même origine. */
  readonly SITE_URL?: string;
  /** Ajouté par OAuthProvider à chaque requête. */
  readonly OAUTH_PROVIDER: OAuthHelpers;
}

/** Seule portée accordée en V1 : lecture. Les écritures viendront avec leurs propres portées. */
export const READ_SCOPE = "mcp:read";

/**
 * Ce que l'autorisation enregistre (chiffré par la bibliothèque) et que chaque appel MCP reçoit.
 * Le tenant vient de la session du site au moment du consentement, jamais du client MCP.
 */
export const grantPropsSchema = z.strictObject({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  tenantName: z.string(),
});
export type GrantProps = z.infer<typeof grantPropsSchema>;

/**
 * Origine canonique : HTTPS, ou HTTP seulement sur la boucle locale (`wrangler dev`).
 * Renvoie `null` si la configuration manque ou est invalide : le serveur refuse alors de servir.
 */
export function publicOrigin(env: Partial<Env>): string | null {
  const raw = env.MCP_PUBLIC_ORIGIN;
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) return null;
  if (url.origin !== raw.replace(/\/$/, "")) return null;
  return url.origin;
}
