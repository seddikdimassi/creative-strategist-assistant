import { describe, expect, it, vi } from "vitest";
import {
  createDohResolver,
  READ_LIMITS,
  readPublicPage,
  type Fetcher,
  type PageReaderDeps,
} from "./read-page.js";

const PUBLIC = ["104.20.23.154"];
const html = (body: string, init: ResponseInit = {}): Response =>
  new Response(body, { headers: { "content-type": "text/html; charset=utf-8" }, ...init });
const redirect = (location: string): Response =>
  new Response(null, { status: 302, headers: { location } });

function deps(fetchImpl: Fetcher, addresses: readonly string[] = PUBLIC): PageReaderDeps {
  return { fetch: vi.fn(fetchImpl), resolveHost: vi.fn(async () => addresses) };
}

describe("readPublicPage", () => {
  it("lit une page HTML publique sans envoyer de cookie", async () => {
    const d = deps(async () => html("<title>ok</title>"));
    const result = await readPublicPage("https://shop.example.com/p/1", d);
    expect(result).toEqual({
      ok: true,
      url: "https://shop.example.com/p/1",
      html: "<title>ok</title>",
    });
    const init = vi.mocked(d.fetch).mock.calls[0]?.[1];
    expect(init?.redirect).toBe("manual");
    expect(Object.keys(init?.headers ?? {})).not.toContain("cookie");
  });

  it("refuse une URL interdite avant toute requête réseau", async () => {
    const d = deps(async () => html("x"));
    const result = await readPublicPage("http://127.0.0.1/admin", d);
    expect(result).toEqual({
      ok: false,
      error: { code: "url_rejected", reason: "ip_literal_not_allowed" },
    });
    expect(d.resolveHost).not.toHaveBeenCalled();
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("refuse un nom de domaine qui pointe vers une adresse privée, sans le contacter", async () => {
    for (const addresses of [["10.0.0.5"], ["104.20.23.154", "169.254.169.254"], ["::1"]]) {
      const d = deps(async () => html("x"), addresses);
      const result = await readPublicPage("https://rebind.example.com/", d);
      expect(result).toEqual({ ok: false, error: { code: "private_address" } });
      expect(d.fetch).not.toHaveBeenCalled();
    }
  });

  it("refuse un domaine inexistant et signale une panne DNS (refus par défaut)", async () => {
    expect(
      await readPublicPage(
        "https://nope.example.com/",
        deps(async () => html("x"), []),
      ),
    ).toEqual({
      ok: false,
      error: { code: "host_not_found" },
    });
    const broken: PageReaderDeps = {
      fetch: vi.fn(async () => html("x")),
      resolveHost: async () => {
        throw new Error("dns");
      },
    };
    expect(await readPublicPage("https://shop.example.com/", broken)).toEqual({
      ok: false,
      error: { code: "dns_failed" },
    });
    expect(broken.fetch).not.toHaveBeenCalled();
  });

  it("suit une redirection publique et revalide chaque étape", async () => {
    const d = deps(async (url) =>
      url === "http://shop.example.com/p"
        ? redirect("https://www.shop.example.com/p")
        : html("fin"),
    );
    const result = await readPublicPage("http://shop.example.com/p", d);
    expect(result).toEqual({ ok: true, url: "https://www.shop.example.com/p", html: "fin" });
    expect(d.resolveHost).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["http://169.254.169.254/latest/meta-data/", "ip_literal_not_allowed"],
    ["http://localhost/", "host_not_allowed"],
    ["file:///etc/passwd", "scheme_not_allowed"],
    ["https://shop.example.com:8080/", "port_not_allowed"],
  ])("refuse une redirection vers %s", async (location, reason) => {
    const d = deps(async () => redirect(location));
    const result = await readPublicPage("https://shop.example.com/p", d);
    expect(result).toEqual({ ok: false, error: { code: "redirect_rejected", reason } });
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });

  it("limite le nombre de redirections", async () => {
    let count = 0;
    const d = deps(async () => redirect(`https://shop.example.com/r${++count}`));
    const result = await readPublicPage("https://shop.example.com/r0", d);
    expect(result).toEqual({ ok: false, error: { code: "too_many_redirects" } });
    expect(d.fetch).toHaveBeenCalledTimes(READ_LIMITS.maxRedirects + 1);
  });

  it("ne contourne pas une page protégée", async () => {
    for (const status of [401, 403, 429]) {
      const result = await readPublicPage(
        "https://shop.example.com/p",
        deps(async () => html("login", { status })),
      );
      expect(result).toEqual({ ok: false, error: { code: "access_denied", status } });
    }
  });

  it("refuse les erreurs HTTP et les contenus non HTML", async () => {
    expect(
      await readPublicPage(
        "https://shop.example.com/p",
        deps(async () => html("x", { status: 404 })),
      ),
    ).toEqual({ ok: false, error: { code: "http_error", status: 404 } });
    const pdf = new Response("%PDF", { headers: { "content-type": "application/pdf" } });
    expect(
      await readPublicPage(
        "https://shop.example.com/p",
        deps(async () => pdf),
      ),
    ).toEqual({
      ok: false,
      error: { code: "not_html" },
    });
  });

  it("refuse une page trop volumineuse, annoncée ou non", async () => {
    const declared = html("x", {
      headers: { "content-type": "text/html", "content-length": String(READ_LIMITS.maxBytes + 1) },
    });
    expect(
      await readPublicPage(
        "https://shop.example.com/p",
        deps(async () => declared),
      ),
    ).toEqual({
      ok: false,
      error: { code: "too_large" },
    });
    const streamed = html("a".repeat(READ_LIMITS.maxBytes + 10));
    expect(
      await readPublicPage(
        "https://shop.example.com/p",
        deps(async () => streamed),
      ),
    ).toEqual({
      ok: false,
      error: { code: "too_large" },
    });
  });

  it("distingue délai dépassé et échec réseau", async () => {
    const timeout = deps(async () => {
      throw new DOMException("timeout", "TimeoutError");
    });
    expect(await readPublicPage("https://shop.example.com/p", timeout)).toEqual({
      ok: false,
      error: { code: "timeout" },
    });
    const down = deps(async () => {
      throw new TypeError("network");
    });
    expect(await readPublicPage("https://shop.example.com/p", down)).toEqual({
      ok: false,
      error: { code: "fetch_failed" },
    });
  });
});

describe("createDohResolver", () => {
  const answer = (body: unknown): Response =>
    new Response(JSON.stringify(body), { headers: { "content-type": "application/dns-json" } });

  it("réunit les enregistrements A et AAAA et ignore les CNAME", async () => {
    const fetcher: Fetcher = async (url) =>
      url.includes("type=AAAA")
        ? answer({ Status: 0, Answer: [{ type: 28, data: "2606:4700::6812:179a" }] })
        : answer({
            Status: 0,
            Answer: [
              { type: 5, data: "cdn.example.net." },
              { type: 1, data: "104.20.23.154" },
            ],
          });
    expect(await createDohResolver(fetcher)("shop.example.com")).toEqual([
      "104.20.23.154",
      "2606:4700::6812:179a",
    ]);
  });

  it("renvoie une liste vide pour un domaine inexistant", async () => {
    expect(await createDohResolver(async () => answer({ Status: 3 }))("nope.example.com")).toEqual(
      [],
    );
  });

  it("échoue (refus par défaut) si le résolveur répond mal", async () => {
    await expect(
      createDohResolver(async () => answer({ Status: 2 }))("x.example.com"),
    ).rejects.toThrow();
    await expect(
      createDohResolver(async () => new Response("", { status: 500 }))("x.example.com"),
    ).rejects.toThrow();
  });
});
