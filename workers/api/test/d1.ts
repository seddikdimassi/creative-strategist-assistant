import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../../packages/db/migrations/", import.meta.url));

/**
 * Découpe un fichier SQL en instructions (commentaires `--` ignorés).
 * Un déclencheur (`CREATE TRIGGER … BEGIN … END;`) contient des `;` : il reste une seule instruction.
 */
export function splitSql(sql: string): string[] {
  const parts = sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement !== "");
  const statements: string[] = [];
  let trigger: string[] | null = null;
  for (const part of parts) {
    if (trigger) {
      trigger.push(part);
      if (/^END$/i.test(part)) {
        statements.push(trigger.join(";\n"));
        trigger = null;
      }
    } else if (/^CREATE\s+TRIGGER\b/i.test(part)) {
      trigger = [part];
    } else {
      statements.push(part);
    }
  }
  if (trigger) throw new Error("Déclencheur SQL sans END");
  return statements;
}

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort();
}

export async function applySql(db: D1Database, sql: string): Promise<void> {
  const statements = splitSql(sql);
  if (statements.length > 0) await db.batch(statements.map((statement) => db.prepare(statement)));
}

/** Base D1 locale, en mémoire, avec toutes les migrations appliquées. */
export async function createTestDb(): Promise<{ db: D1Database; dispose: () => Promise<void> }> {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: fileURLToPath(new URL("./d1.jsonc", import.meta.url)),
    persist: false,
  });
  for (const file of migrationFiles()) {
    await applySql(proxy.env.DB, readFileSync(`${MIGRATIONS_DIR}${file}`, "utf8"));
  }
  return { db: proxy.env.DB, dispose: proxy.dispose };
}
