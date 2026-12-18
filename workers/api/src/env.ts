export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  readonly ENVIRONMENT?: string;
  /** Base D1 : comptes, espaces, produits, briefs. */
  readonly DB: D1Database;
  /** Secret de signature des sessions (32 caractères minimum). Secret Cloudflare, jamais dans le repo. */
  readonly BETTER_AUTH_SECRET: string;
  /** Origine publique du front, par laquelle passent toutes les requêtes (ex. https://…workers.dev). */
  readonly BETTER_AUTH_URL: string;
  /** Limite de débit de la lecture d'URL (optionnelle en test). */
  readonly READ_LIMITER?: RateLimiter;
  /** Limite de débit des tentatives de connexion et d'inscription (optionnelle en test). */
  readonly AUTH_LIMITER?: RateLimiter;
  /** « claude » pour le vrai modèle ; toute autre valeur (ou absence) = fournisseur simulé, sans coût. */
  readonly LLM_PROVIDER?: string;
  /** Clé API Anthropic : secret Cloudflare uniquement, jamais dans le repo ni les journaux. */
  readonly ANTHROPIC_API_KEY?: string;
  /** Identifiants de comptes administrateurs, séparés par des virgules (pas des e-mails : non vérifiés). */
  readonly ADMIN_USER_IDS?: string;
  /** Relecteurs natifs du lexique (identifiants de comptes, séparés par des virgules). */
  readonly REVIEWER_USER_IDS?: string;
}
