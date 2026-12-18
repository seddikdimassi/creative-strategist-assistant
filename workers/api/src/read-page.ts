import { checkPublicHttpUrl, isPublicIp, type UrlRejection } from "@jalgha/core";

/**
 * Lecture sûre d'une page publique (anti-SSRF) : adaptateur HTTP, la logique de validation vit dans @jalgha/core.
 *  - chaque URL (initiale et de redirection) est validée, puis son nom d'hôte résolu : toute adresse non publique = refus ;
 *  - redirections suivies à la main, en nombre limité ;
 *  - délai, type de contenu et taille bornés ;
 *  - aucun cookie ni identifiant envoyé ; une page protégée (login, CAPTCHA) est refusée, jamais contournée.
 * Limite connue : la résolution DNS de contrôle et celle de la requête sont distinctes (fenêtre de rebinding).
 * Sur Workers, le runtime n'a de toute façon pas accès à un réseau privé.
 */

export const READ_LIMITS = {
  maxRedirects: 3,
  timeoutMs: 10_000,
  // Les pages Shopify réelles font couramment 2 à 5 Mo de HTML (mesuré le 05/12/2026 : 2,5 Mo).
  maxBytes: 8 * 1024 * 1024,
} as const;

export type ReadPageError =
  | { readonly code: "url_rejected"; readonly reason: UrlRejection }
  | { readonly code: "redirect_rejected"; readonly reason: UrlRejection }
  | { readonly code: "host_not_found" }
  | { readonly code: "private_address" }
  | { readonly code: "dns_failed" }
  | { readonly code: "too_many_redirects" }
  | { readonly code: "access_denied"; readonly status: number }
  | { readonly code: "http_error"; readonly status: number }
  | { readonly code: "not_html" }
  | { readonly code: "too_large" }
  | { readonly code: "timeout" }
  | { readonly code: "fetch_failed" };

export type ReadPageResult =
  | { readonly ok: true; readonly url: string; readonly html: string }
  | { readonly ok: false; readonly error: ReadPageError };

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface PageReaderDeps {
  readonly fetch: Fetcher;
  /** Renvoie les adresses IP (A et AAAA) d'un nom d'hôte ; liste vide si le nom n'existe pas. */
  readonly resolveHost: (host: string) => Promise<readonly string[]>;
}

interface DohAnswer {
  readonly type?: unknown;
  readonly data?: unknown;
}

/** Résolution DNS via DNS-over-HTTPS (format JSON), utilisable depuis un Worker. */
export function createDohResolver(fetcher: Fetcher): PageReaderDeps["resolveHost"] {
  const query = async (host: string, type: "A" | "AAAA"): Promise<string[]> => {
    const endpoint = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`;
    const response = await fetcher(endpoint, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error("dns_failed");
    const body: { Status?: unknown; Answer?: unknown } = await response.json();
    if (body.Status === 3) return []; // NXDOMAIN
    if (body.Status !== 0) throw new Error("dns_failed");
    const wanted = type === "A" ? 1 : 28;
    const answers: readonly DohAnswer[] = Array.isArray(body.Answer) ? body.Answer : [];
    return answers
      .filter((answer) => answer.type === wanted && typeof answer.data === "string")
      .map((answer) => String(answer.data));
  };
  return async (host) => {
    const [v4, v6] = await Promise.all([query(host, "A"), query(host, "AAAA")]);
    return [...v4, ...v6];
  };
}

async function readBodyCapped(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function decodeBody(bytes: Uint8Array, contentType: string): string {
  const charset = /charset\s*=\s*"?([\w-]+)/i.exec(contentType)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

export async function readPublicPage(input: string, deps: PageReaderDeps): Promise<ReadPageResult> {
  const fail = (error: ReadPageError): ReadPageResult => ({ ok: false, error });
  let target = input;

  for (let hop = 0; hop <= READ_LIMITS.maxRedirects; hop++) {
    const check = checkPublicHttpUrl(target);
    if (!check.ok) {
      return fail({ code: hop === 0 ? "url_rejected" : "redirect_rejected", reason: check.reason });
    }
    const url = check.url;

    let addresses: readonly string[];
    try {
      addresses = await deps.resolveHost(url.hostname);
    } catch {
      return fail({ code: "dns_failed" });
    }
    if (addresses.length === 0) return fail({ code: "host_not_found" });
    if (!addresses.every(isPublicIp)) return fail({ code: "private_address" });

    let response: Response;
    try {
      response = await deps.fetch(url.href, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(READ_LIMITS.timeoutMs),
        headers: {
          accept: "text/html,application/xhtml+xml",
          "accept-language": "fr,ar;q=0.8,en;q=0.5",
          "user-agent": "Mozilla/5.0 (compatible; product-page-reader/0.1)",
        },
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      return fail({
        code: name === "TimeoutError" || name === "AbortError" ? "timeout" : "fetch_failed",
      });
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (location === null) return fail({ code: "http_error", status: response.status });
      try {
        target = new URL(location, url).href;
      } catch {
        return fail({ code: "redirect_rejected", reason: "invalid_url" });
      }
      continue;
    }

    if (response.status === 401 || response.status === 403 || response.status === 429) {
      await response.body?.cancel();
      return fail({ code: "access_denied", status: response.status });
    }
    if (!response.ok) {
      await response.body?.cancel();
      return fail({ code: "http_error", status: response.status });
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!/^\s*(?:text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
      await response.body?.cancel();
      return fail({ code: "not_html" });
    }
    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (declaredLength > READ_LIMITS.maxBytes) {
      await response.body?.cancel();
      return fail({ code: "too_large" });
    }

    let bytes: Uint8Array | null;
    try {
      bytes = await readBodyCapped(response, READ_LIMITS.maxBytes);
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      return fail({
        code: name === "TimeoutError" || name === "AbortError" ? "timeout" : "fetch_failed",
      });
    }
    if (bytes === null) return fail({ code: "too_large" });
    return { ok: true, url: url.href, html: decodeBody(bytes, contentType) };
  }

  return fail({ code: "too_many_redirects" });
}
