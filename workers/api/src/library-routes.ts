import { CREATIVE_LIBRARY } from "@jalgha/core";
import type { Hono } from "hono";
import { fail, type AppEnv } from "./http.js";
import { isReviewer } from "./lexicon-routes.js";

const NOT_FOUND = { status: 404, code: "not_found", message: "Introuvable." } as const;

/**
 * Bibliothèque créative, brouillons compris, pour la relecture par Seddik et les relecteurs.
 * Invisible (404) pour les autres comptes. Rien ici n'est servi à la génération : seule
 * `servableEntries()` (entrées validées) l'est.
 */
export function registerLibraryRoutes(app: Hono<AppEnv>): void {
  app.get("/api/v1/library", (c) => {
    if (!isReviewer(c.env, c.get("user").id)) return fail(c, NOT_FOUND);
    return c.json({ entries: CREATIVE_LIBRARY });
  });
}
