import { describe, expect, it } from "vitest";
import { route } from "./route.js";

describe("aiguillage du site", () => {
  it("envoie l'API, le MCP et OAuth à leurs Workers", () => {
    expect(route("/api/v1/me")).toBe("api");
    expect(route("/api")).toBe("api");
    expect(route("/mcp")).toBe("mcp");
    expect(route("/oauth/authorize")).toBe("mcp");
    expect(route("/oauth/token")).toBe("mcp");
    expect(route("/.well-known/oauth-protected-resource/mcp")).toBe("mcp");
    expect(route("/.well-known/oauth-authorization-server")).toBe("mcp");
  });

  it("sert le reste en statique, sans confondre les préfixes", () => {
    expect(route("/")).toBe("assets");
    expect(route("/apiculture")).toBe("assets");
    expect(route("/mcpx")).toBe("assets");
    expect(route("/oauthentique")).toBe("assets");
    expect(route("/.well-known/security.txt")).toBe("assets");
    expect(route("/assets/index.js")).toBe("assets");
  });
});
