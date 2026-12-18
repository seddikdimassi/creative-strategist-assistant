import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Env } from "../src/index.js";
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

describe("bibliothèque créative (API)", () => {
  it("est lisible par un relecteur ou un administrateur, invisible pour les autres", async () => {
    const client = await h.withTenant("client-lib@example.test");
    const reviewer = await h.signUp("relecteur-lib@example.test");
    const admin = await h.signUp("admin-lib@example.test");

    const hidden = await h.call("/api/v1/library", { cookie: client.cookie });
    expect(hidden.status).toBe(404);

    const asReviewer = await h.call("/api/v1/library", {
      cookie: reviewer.cookie,
      env: { REVIEWER_USER_IDS: reviewer.userId },
    });
    expect(asReviewer.status).toBe(200);
    const entries = asReviewer.json["entries"] as Array<{ id: string; review: { status: string } }>;
    expect(entries.map((entry) => entry.id)).toContain("lever.fomo");
    expect(entries.every((entry) => entry.review.status === "draft")).toBe(true);

    const asAdmin = await h.call("/api/v1/library", {
      cookie: admin.cookie,
      env: { ADMIN_USER_IDS: admin.userId },
    });
    expect(asAdmin.status).toBe(200);
  });

  it("exige une session", async () => {
    expect((await h.call("/api/v1/library")).status).toBe(401);
  });
});
