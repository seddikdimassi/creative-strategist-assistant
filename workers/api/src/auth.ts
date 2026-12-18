import { betterAuth } from "better-auth";
import type { Env } from "./env.js";
import { hashPassword, verifyPassword } from "./password.js";

/**
 * Comptes par e-mail et mot de passe (Better Auth sur D1).
 *  - mots de passe hachés en PBKDF2 natif (voir password.ts), jamais stockés ni journalisés en clair ;
 *  - session par cookie HttpOnly, même origine que le front (pas de cookie tiers) ;
 *  - pas d'envoi d'e-mail à ce stade : ni vérification d'adresse, ni réinitialisation par e-mail.
 * L'instance dépend des bindings de la requête : elle est créée à la demande et mise en cache par base.
 */
function build(env: Env) {
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: [new URL(env.BETTER_AUTH_URL).origin],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      password: { hash: hashPassword, verify: verifyPassword },
    },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof build>;

const instances = new WeakMap<object, Auth>();

/** Configuration d'authentification complète ? Sinon l'API refuse de servir (échec fermé). */
export function isAuthConfigured(env: Partial<Env>): env is Env {
  return (
    env.DB !== undefined &&
    typeof env.BETTER_AUTH_SECRET === "string" &&
    env.BETTER_AUTH_SECRET.length >= 32 &&
    typeof env.BETTER_AUTH_URL === "string" &&
    URL.canParse(env.BETTER_AUTH_URL)
  );
}

export function getAuth(env: Env): Auth {
  let auth = instances.get(env.DB);
  if (!auth) {
    auth = build(env);
    instances.set(env.DB, auth);
  }
  return auth;
}
