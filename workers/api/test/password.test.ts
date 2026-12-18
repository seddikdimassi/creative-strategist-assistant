import { describe, expect, it } from "vitest";
import { hashPassword, PBKDF2_ITERATIONS, verifyPassword } from "../src/password.js";

describe("mots de passe", () => {
  it("hache avec un sel aléatoire et vérifie", async () => {
    const first = await hashPassword("un mot de passe solide");
    const second = await hashPassword("un mot de passe solide");
    expect(first).toMatch(new RegExp(`^pbkdf2-sha256\\$${PBKDF2_ITERATIONS}\\$[^$]+\\$[^$]+$`));
    expect(first).not.toBe(second);
    expect(first).not.toContain("solide");
    expect(await verifyPassword({ hash: first, password: "un mot de passe solide" })).toBe(true);
    expect(await verifyPassword({ hash: first, password: "un mot de passe solidE" })).toBe(false);
  });

  it("accepte un nombre d'itérations inférieur déjà stocké", async () => {
    const stored = await hashPassword("abc");
    const [prefix, , salt] = stored.split("$");
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode("abc"),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const saltBytes = Uint8Array.from(atob(salt ?? ""), (char) => char.charCodeAt(0));
    const bits = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: 1000 },
        key,
        256,
      ),
    );
    const legacy = `${prefix}$1000$${salt}$${btoa(String.fromCharCode(...bits))}`;
    expect(await verifyPassword({ hash: legacy, password: "abc" })).toBe(true);
  });

  it.each([
    "",
    "texte",
    "scrypt$1$a$b",
    "pbkdf2-sha256$abc$AAAA$AAAA",
    "pbkdf2-sha256$0$AAAA$AAAA",
    `pbkdf2-sha256$${PBKDF2_ITERATIONS + 1}$AAAA$AAAA`,
    "pbkdf2-sha256$1000$AAAA$AAAA",
    "pbkdf2-sha256$1000$***$AAAA",
    "pbkdf2-sha256$1000$AAAA$AAAA$extra",
  ])("refuse un format illisible ou inattendu (%s)", async (hash) => {
    expect(await verifyPassword({ hash, password: "abc" })).toBe(false);
  });
});
