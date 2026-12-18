import { z } from "zod";
import type { Env } from "./env.js";

/** Compte connecté sur le site, tel que l'API le décrit (`GET /api/v1/me`). */
export interface Account {
  readonly userId: string;
  readonly email: string;
  readonly tenant: { readonly id: string; readonly name: string } | null;
}

const meSchema = z.object({
  user: z.object({ id: z.string().min(1), email: z.string() }),
  tenant: z.object({ id: z.string().min(1), name: z.string() }).nullable(),
});

/**
 * Reconnaît la session du site en relayant le seul cookie à l'API (service binding, jamais Internet).
 * `null` : pas de session. Toute autre réponse inattendue est une panne, pas un refus : elle remonte.
 */
export async function currentAccount(
  env: Env,
  request: Request,
  origin: string,
): Promise<Account | null> {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  const response = await env.API.fetch(
    new Request(`${origin}/api/v1/me`, { headers: { cookie, accept: "application/json" } }),
  );
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`Vérification de session impossible (${response.status}).`);
  const me = meSchema.parse(await response.json());
  return {
    userId: me.user.id,
    email: me.user.email,
    tenant: me.tenant ? { id: me.tenant.id, name: me.tenant.name } : null,
  };
}
