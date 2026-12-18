import { describe, expect, it } from "vitest";
import { publicOrigin } from "../src/env.js";
import { escapeHtml, grantedScopes } from "../src/pages.js";

describe("origine publique", () => {
  it("accepte HTTPS, et HTTP seulement en boucle locale", () => {
    expect(publicOrigin({ MCP_PUBLIC_ORIGIN: "https://jalgha.example" })).toBe(
      "https://jalgha.example",
    );
    expect(publicOrigin({ MCP_PUBLIC_ORIGIN: "http://localhost:8788" })).toBe(
      "http://localhost:8788",
    );
    expect(publicOrigin({ MCP_PUBLIC_ORIGIN: "http://jalgha.example" })).toBeNull();
  });

  it("échoue fermé si la valeur manque ou n'est pas une origine canonique", () => {
    expect(publicOrigin({})).toBeNull();
    expect(publicOrigin({ MCP_PUBLIC_ORIGIN: "pas une url" })).toBeNull();
    expect(publicOrigin({ MCP_PUBLIC_ORIGIN: "https://jalgha.example/mcp" })).toBeNull();
    expect(publicOrigin({ MCP_PUBLIC_ORIGIN: "https://JALGHA.example" })).toBeNull();
    expect(publicOrigin({ MCP_PUBLIC_ORIGIN: "https://user@jalgha.example" })).toBeNull();
  });
});

describe("page de consentement", () => {
  it("échappe tout caractère HTML actif", () => {
    expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe(
      "&#60;script&#62;&#34;x&#34;&#38;&#39;y&#39;&#60;/script&#62;",
    );
  });

  it("accorde la lecture quand le client ne demande aucune portée", () => {
    expect(grantedScopes([])).toEqual(["mcp:read"]);
    expect(grantedScopes(["mcp:read"])).toEqual(["mcp:read"]);
  });
});
