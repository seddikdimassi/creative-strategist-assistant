import type { Context } from "hono";
import type { z } from "zod";
import type { Env } from "./env.js";
import type { Tenant } from "./store.js";

/** Types et aides HTTP partagés par les routes de l'API. */

export interface SessionUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { user: SessionUser; tenant: Tenant | null };
};
export type AppContext = Context<AppEnv>;

export type ErrorStatus = 400 | 401 | 402 | 403 | 404 | 409 | 413 | 422 | 429 | 502 | 503 | 504;

export interface ApiError {
  readonly status: ErrorStatus;
  readonly code: string;
  readonly message: string;
}

export const MAX_BODY_CHARS = 16_384;

export const fail = (c: AppContext, error: ApiError) =>
  c.json({ error: { code: error.code, message: error.message } }, error.status);

export async function parseBody<T>(c: AppContext, schema: z.ZodType<T>): Promise<T | ApiError> {
  const text = await c.req.text();
  if (text.length > MAX_BODY_CHARS) {
    return { status: 413, code: "request_too_large", message: "Requête trop volumineuse." };
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const field = parsed.error.issues[0]?.path.join(".") ?? "";
  return {
    status: 400,
    code: "invalid_request",
    message:
      field === ""
        ? "Requête invalide : corps JSON inattendu."
        : `Requête invalide : champ « ${field} » manquant, inconnu ou incorrect.`,
  };
}

export const isApiError = (value: unknown): value is ApiError =>
  typeof value === "object" && value !== null && "status" in value && "code" in value;
