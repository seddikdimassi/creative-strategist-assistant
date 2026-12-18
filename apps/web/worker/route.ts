/**
 * Aiguillage du site. Tout passe par une seule origine, pour que les cookies de session restent
 * « first-party » et que l'origine OAuth du MCP soit celle du site.
 */
export type Target = "api" | "mcp" | "assets";

/** Chemins du serveur MCP : point MCP, autorisation OAuth et métadonnées de découverte. */
const MCP_PREFIXES = ["/mcp", "/oauth", "/.well-known/oauth-protected-resource"] as const;
const MCP_EXACT = ["/.well-known/oauth-authorization-server"] as const;

const under = (pathname: string, prefix: string): boolean =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

export function route(pathname: string): Target {
  if (under(pathname, "/api")) return "api";
  if (MCP_EXACT.some((path) => pathname === path)) return "mcp";
  if (MCP_PREFIXES.some((prefix) => under(pathname, prefix))) return "mcp";
  return "assets";
}
