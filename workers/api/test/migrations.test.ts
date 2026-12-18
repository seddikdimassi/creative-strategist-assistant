import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applySql, createTestDb, migrationFiles } from "./d1.js";

const ROLLBACKS = fileURLToPath(new URL("../../../packages/db/rollbacks/", import.meta.url));

let db: D1Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDb());
});
afterAll(async () => {
  await dispose();
});

const tables = async (): Promise<string[]> => {
  const { results } = await db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table'
         AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'
       ORDER BY name`,
    )
    .all<{ name: string }>();
  return results.map((row) => row.name);
};

describe("migrations D1", () => {
  it("créent les tables de comptes et d'espace", async () => {
    expect(await tables()).toEqual([
      "account",
      "brief_version",
      "credit_ledger",
      "lexicon_entry",
      "lexicon_event",
      "portfolio",
      "product",
      "product_event",
      "session",
      "tenant",
      "tenant_member",
      "user",
      "verification",
    ]);
  });

  it("chaque migration a son rollback, et les rollbacks annulent tout", async () => {
    const files = migrationFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const file of [...files].reverse()) {
      const rollback = readFileSync(`${ROLLBACKS}${file.replace(/\.sql$/, ".down.sql")}`, "utf8");
      await applySql(db, rollback);
    }
    expect(await tables()).toEqual([]);
  });
});
