import { route } from "./route.js";

/**
 * Worker du site : sert le front statique, relaie /api/* vers l'API et les chemins MCP/OAuth vers
 * le serveur MCP, par service bindings. La requête est transmise telle quelle (même URL) : l'API et
 * le MCP voient l'origine publique du site. Aucune logique de sécurité ici : elle est appliquée en aval.
 */
interface Env {
  readonly ASSETS: Fetcher;
  readonly API: Fetcher;
  readonly MCP: Fetcher;
}

export default {
  fetch(request, env) {
    switch (route(new URL(request.url).pathname)) {
      case "api":
        return env.API.fetch(request);
      case "mcp":
        return env.MCP.fetch(request);
      default:
        return env.ASSETS.fetch(request);
    }
  },
} satisfies ExportedHandler<Env>;
