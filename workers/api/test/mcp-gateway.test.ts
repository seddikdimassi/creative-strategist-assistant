import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Env } from "../src/index.js";
import { createMcpGateway } from "../src/mcp-gateway.js";
import { createTestDb } from "./d1.js";
import { createHarness, ORIGIN } from "./harness.js";

let env: Env;
let dispose: () => Promise<void>;

beforeAll(async () => {
  const test = await createTestDb();
  dispose = test.dispose;
  env = {
    DB: test.db,
    BETTER_AUTH_SECRET: "s".repeat(16) + crypto.randomUUID(),
    BETTER_AUTH_URL: ORIGIN,
  };
});
afterAll(async () => {
  await dispose();
});

const h = createHarness(() => env);

describe("passerelle MCP", () => {
  it("ne sert que l'espace du jeton, et seulement à un membre de cet espace", async () => {
    const alice = await h.withTenant("alice-mcp@example.test");
    const bob = await h.withTenant("bob-mcp@example.test");
    const productA = await h.addProduct(alice.cookie);
    await h.confirmProduct(alice.cookie, productA);
    const gateway = createMcpGateway(env.DB);
    const grantA = { userId: alice.userId, tenantId: alice.tenantId };

    const brand = await gateway.brandContext(grantA);
    expect(brand).toMatchObject({ ok: true, data: { tenant: { id: alice.tenantId } } });

    const list = await gateway.listProducts(grantA);
    expect(list.ok && list.data.products.map((p) => p.id)).toEqual([productA]);

    const understanding = await gateway.productUnderstanding(grantA, productA);
    expect(understanding.ok).toBe(true);
    if (understanding.ok) {
      expect(understanding.data.brief.recommendationsAllowed).toBe(true);
      const price = understanding.data.brief.entries.find((e) => e.topic === "price");
      expect(price?.label).toBe("Prix");
      expect(price?.answer.status).toBeDefined();
      expect(price?.answer.sources).toBeDefined();
    }

    // Bob ne voit pas le produit d'Alice, même en connaissant son identifiant.
    const grantB = { userId: bob.userId, tenantId: bob.tenantId };
    expect(await gateway.productUnderstanding(grantB, productA)).toEqual({
      ok: false,
      code: "not_found",
    });
    const listB = await gateway.listProducts(grantB);
    expect(listB.ok && listB.data.products).toEqual([]);
  });

  it("refuse un jeton qui associe un utilisateur à un espace qui n'est pas le sien", async () => {
    const carol = await h.withTenant("carol-mcp@example.test");
    const dave = await h.withTenant("dave-mcp@example.test");
    const gateway = createMcpGateway(env.DB);
    const forged = { userId: carol.userId, tenantId: dave.tenantId };
    expect(await gateway.brandContext(forged)).toEqual({ ok: false, code: "forbidden" });
    expect(await gateway.listProducts(forged)).toEqual({ ok: false, code: "forbidden" });
  });

  it("refuse une autorisation mal formée ou un utilisateur sans espace", async () => {
    const lone = await h.signUp("lone-mcp@example.test");
    const gateway = createMcpGateway(env.DB);
    expect(await gateway.brandContext({ userId: lone.userId, tenantId: "x" })).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect(await gateway.brandContext({ userId: "", tenantId: "" } as never)).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect(await gateway.brandContext({ userId: "a", tenantId: "b", extra: 1 } as never)).toEqual({
      ok: false,
      code: "forbidden",
    });
  });

  it("rejette un identifiant de produit invalide", async () => {
    const erin = await h.withTenant("erin-mcp@example.test");
    const gateway = createMcpGateway(env.DB);
    const grant = { userId: erin.userId, tenantId: erin.tenantId };
    expect(await gateway.productUnderstanding(grant, "' OR 1=1 --")).toEqual({
      ok: false,
      code: "invalid",
    });
  });
});
