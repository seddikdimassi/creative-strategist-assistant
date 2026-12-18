import type {
  AdminKind,
  LibraryEntry,
  Balance,
  BriefTopic,
  LedgerKind,
  PortfolioView,
  ProductBrief,
  ProductExtraction,
} from "@jalgha/core";
import type { LexiconDraft, LexiconEntry, LexiconStatus } from "@jalgha/language-packs";

/**
 * Client de l'API. Toutes les requêtes passent par la même origine que le site (`/api/...`) :
 * en local, Vite les relaie vers l'API ; en ligne, le Worker du site les relaie par service binding.
 * La session est un cookie HttpOnly posé par l'API : ce code ne voit jamais de jeton.
 */

export interface User {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export interface Tenant {
  readonly id: string;
  readonly name: string;
  readonly siteUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductSummary {
  readonly id: string;
  readonly url: string;
  readonly name: string | null;
  readonly image: string | null;
  readonly price: string | null;
  readonly briefVersion: number;
  readonly briefState: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductDetail {
  readonly id: string;
  readonly url: string;
  readonly name: string | null;
  readonly extraction: ProductExtraction;
  readonly brief: ProductBrief;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PortfolioPayload {
  readonly id: string;
  readonly createdAt: string;
  /** Le brief a changé depuis la génération. */
  readonly stale: boolean;
  readonly view: PortfolioView;
}

export interface PortfolioState {
  readonly portfolio: PortfolioPayload | null;
  readonly canGenerate: boolean;
  readonly generationCost: number;
  readonly unlockCost: number;
  readonly balance: Balance;
  readonly simulated: boolean;
}

export interface LexiconListing {
  readonly packId: string;
  readonly entries: readonly LexiconEntry[];
  /** Noms des relecteurs cités, par identifiant de compte. */
  readonly people: Readonly<Record<string, string>>;
  readonly options: {
    readonly scripts: readonly LexiconEntry["script"][];
    readonly regions: readonly string[];
    readonly registers: readonly string[];
    readonly sectors: readonly LexiconEntry["sector"][];
    readonly sources: readonly { readonly id: string; readonly title: string }[];
  };
}

export interface LexiconEvent {
  readonly action: "propose" | "edit" | "validate" | "reject";
  readonly actorUserId: string;
  readonly version: number;
  readonly note: string | null;
  readonly createdAt: string;
}

export interface CreditEntry {
  readonly id: string;
  readonly kind: LedgerKind;
  readonly amount: number;
  readonly delta: number;
  readonly subject: string | null;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface TenantOverview {
  readonly id: string;
  readonly name: string;
  readonly siteUrl: string | null;
  readonly ownerEmail: string | null;
  readonly createdAt: string;
  readonly products: number;
  readonly available: number;
}

export interface TestMetrics {
  readonly products: number;
  readonly productsWithConfirmedBrief: number;
  readonly productsWithPortfolio: number;
  readonly productsWithLockedClick: number;
  readonly productsUnlocked: number;
  readonly payIntentYes: number;
  readonly payIntentNo: number;
  readonly rates: {
    readonly briefConfirmed: number | null;
    readonly lockedClick: number | null;
    readonly payIntent: number | null;
  };
}

export type EventKind =
  "locked_content_click" | "unlock_click" | "pay_intent_yes" | "pay_intent_no";

export type BriefAction =
  | { readonly action: "answer"; readonly topic: BriefTopic; readonly answer: string }
  | { readonly action: "skip"; readonly topic: BriefTopic }
  | { readonly action: "skip_remaining" }
  | { readonly action: "confirm" };

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly status: number;
      readonly code: string;
      readonly message: string;
      readonly body: Record<string, unknown>;
    };

/** Messages des erreurs de compte, par code renvoyé par la bibliothèque d'authentification. */
const AUTH_MESSAGES: Readonly<Record<string, string>> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou mot de passe incorrect.",
  USER_ALREADY_EXISTS: "Un compte existe déjà avec cet e-mail. Connectez-vous.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Un compte existe déjà avec cet e-mail. Connectez-vous.",
  PASSWORD_TOO_SHORT: "Mot de passe trop court (10 caractères minimum).",
  PASSWORD_TOO_LONG: "Mot de passe trop long (128 caractères maximum).",
  INVALID_EMAIL: "Adresse e-mail invalide.",
  INVALID_PASSWORD: "Mot de passe actuel incorrect.",
};

async function request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      headers: { "content-type": "application/json", ...init.headers },
    });
  } catch {
    return {
      ok: false,
      status: 0,
      code: "network",
      message: "Impossible de joindre le service. Vérifiez votre connexion.",
      body: {},
    };
  }
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === "object" && parsed !== null) body = parsed as Record<string, unknown>;
  } catch {
    // Corps vide ou non JSON.
  }
  if (response.ok) return { ok: true, data: body as T };

  const error = body["error"];
  const nested =
    typeof error === "object" && error !== null ? (error as Record<string, unknown>) : {};
  const code = String(nested["code"] ?? body["code"] ?? "error");
  const message =
    AUTH_MESSAGES[code] ??
    (typeof nested["message"] === "string" ? nested["message"] : undefined) ??
    (response.status === 429
      ? "Trop de tentatives. Patientez une minute puis réessayez."
      : `Le service a répondu avec une erreur (${response.status}).`);
  return { ok: false, status: response.status, code, message, body };
}

const post = <T>(path: string, body: unknown, method = "POST") =>
  request<T>(path, { method, body: JSON.stringify(body) });

export const api = {
  signUp: (input: { name: string; email: string; password: string }) =>
    post<unknown>("/api/auth/sign-up/email", input),
  signIn: (input: { email: string; password: string }) =>
    post<unknown>("/api/auth/sign-in/email", input),
  signOut: () => post<unknown>("/api/auth/sign-out", {}),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    post<unknown>("/api/auth/change-password", { ...input, revokeOtherSessions: true }),

  me: () =>
    request<{ user: User; tenant: Tenant | null; isAdmin?: boolean; isReviewer?: boolean }>(
      "/api/v1/me",
    ),
  createTenant: (input: { name: string; siteUrl: string | null }) =>
    post<{ tenant: Tenant }>("/api/v1/tenant", input),
  updateTenant: (input: { name: string; siteUrl: string | null }) =>
    post<{ tenant: Tenant }>("/api/v1/tenant", input, "PATCH"),

  listProducts: () => request<{ products: ProductSummary[] }>("/api/v1/products"),
  addProduct: (url: string) => post<{ product: ProductDetail }>("/api/v1/products", { url }),
  getProduct: (id: string) =>
    request<{ product: ProductDetail }>(`/api/v1/products/${encodeURIComponent(id)}`),
  deleteProduct: (id: string) =>
    request<{ ok: true }>(`/api/v1/products/${encodeURIComponent(id)}`, { method: "DELETE" }),
  briefAction: (id: string, baseVersion: number, action: BriefAction) =>
    post<{ brief: ProductBrief }>(`/api/v1/products/${encodeURIComponent(id)}/brief`, {
      ...action,
      baseVersion,
    }),

  getPortfolio: (productId: string) =>
    request<PortfolioState>(`/api/v1/products/${encodeURIComponent(productId)}/portfolio`),
  generatePortfolio: (productId: string, idempotencyKey: string) =>
    post<{ portfolio: PortfolioPayload }>(
      `/api/v1/products/${encodeURIComponent(productId)}/portfolio`,
      { idempotencyKey },
    ),
  unlockPortfolio: (productId: string, portfolioId: string, idempotencyKey: string) =>
    post<{ portfolio: PortfolioPayload; balance: Balance }>(
      `/api/v1/products/${encodeURIComponent(productId)}/portfolio/${encodeURIComponent(portfolioId)}/unlock`,
      { idempotencyKey },
    ),
  credits: () =>
    request<{ balance: Balance; costs: Record<string, number>; entries: CreditEntry[] }>(
      "/api/v1/credits",
    ),
  /** Mesure du test : ne bloque jamais l'interface, même en cas d'échec. */
  track: (kind: EventKind, productId?: string, target?: string) =>
    post<{ ok: true }>("/api/v1/events", {
      kind,
      ...(productId ? { productId } : {}),
      ...(target ? { target } : {}),
    }),

  adminTenants: () => request<{ tenants: TenantOverview[] }>("/api/v1/admin/tenants"),
  adminAddCredits: (
    tenantId: string,
    input: { kind: AdminKind; amount: number; reason: string; idempotencyKey: string },
  ) =>
    post<{ entryId: string; balance: Balance }>(
      `/api/v1/admin/tenants/${encodeURIComponent(tenantId)}/credits`,
      input,
    ),
  adminMetrics: () => request<{ metrics: TestMetrics }>("/api/v1/admin/metrics"),

  library: () => request<{ entries: LibraryEntry[] }>("/api/v1/library"),
  lexicon: (filter: { status?: LexiconStatus; q?: string }) => {
    const params = new URLSearchParams();
    if (filter.status) params.set("status", filter.status);
    if (filter.q) params.set("q", filter.q);
    const query = params.toString();
    return request<LexiconListing>(`/api/v1/lexicon${query ? `?${query}` : ""}`);
  },
  proposeLexicon: (draft: LexiconDraft) => post<{ entry: LexiconEntry }>("/api/v1/lexicon", draft),
  editLexicon: (id: string, baseVersion: number, draft: LexiconDraft) =>
    post<{ entry: LexiconEntry }>(
      `/api/v1/lexicon/${encodeURIComponent(id)}`,
      { ...draft, baseVersion },
      "PATCH",
    ),
  reviewLexicon: (
    id: string,
    baseVersion: number,
    action: "validate" | "reject",
    note: string | null,
  ) =>
    post<{ entry: LexiconEntry }>(`/api/v1/lexicon/${encodeURIComponent(id)}/review`, {
      action,
      note,
      baseVersion,
    }),
  lexiconHistory: (id: string) =>
    request<{ events: LexiconEvent[]; people: Record<string, string> }>(
      `/api/v1/lexicon/${encodeURIComponent(id)}/history`,
    ),
};
