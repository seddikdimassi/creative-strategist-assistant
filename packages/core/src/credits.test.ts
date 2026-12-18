import { describe, expect, it } from "vitest";
import {
  balanceOf,
  deltaOf,
  LEDGER_KINDS,
  validateAdminEntry,
  type LedgerEntry,
  type LedgerKind,
} from "./credits.js";

let seq = 0;
function entry(kind: LedgerKind, amount: number, refEntryId: string | null = null): LedgerEntry {
  seq += 1;
  return {
    id: `e${seq}`,
    tenantId: "t1",
    kind,
    amount,
    delta: deltaOf(kind, amount),
    refEntryId,
    subject: null,
    idempotencyKey: `k${seq}`,
    reason: null,
    actorUserId: null,
    createdAt: "2026-12-06T09:00:00.000Z",
  };
}

describe("ledger de crédits", () => {
  it("connaît les neuf types d'écriture des règles du projet", () => {
    expect([...LEDGER_KINDS].sort()).toEqual(
      [
        "admin_adjustment",
        "bonus",
        "capture",
        "expiry",
        "grant",
        "hold",
        "purchase",
        "refund",
        "release",
      ].sort(),
    );
  });

  it("calcule le solde par somme des écritures : hold, capture, release", () => {
    const grant = entry("grant", 5);
    const hold1 = entry("hold", 1);
    const hold2 = entry("hold", 1);
    const hold3 = entry("hold", 2);
    const entries = [
      grant,
      hold1,
      entry("capture", 1, hold1.id),
      hold2,
      entry("release", 1, hold2.id),
      hold3,
    ];
    // 5 − 1 (capturé) − 0 (relâché) − 2 (réservé) = 2 disponibles, 2 réservés.
    expect(balanceOf(entries)).toEqual({ available: 2, held: 2 });
  });

  it("un ajustement administrateur peut être négatif, l'expiration retire", () => {
    expect(
      balanceOf([entry("grant", 10), entry("admin_adjustment", -3), entry("expiry", 2)]),
    ).toEqual({ available: 5, held: 0 });
  });
});

describe("validateAdminEntry", () => {
  it("accepte une attribution motivée", () => {
    expect(validateAdminEntry({ kind: "grant", amount: 10, reason: "Test pilote" })).toEqual({
      ok: true,
      kind: "grant",
    });
  });

  it.each([
    [{ kind: "hold", amount: 1, reason: "x" }, "invalid_kind"],
    [{ kind: "capture", amount: 1, reason: "x" }, "invalid_kind"],
    [{ kind: "grant", amount: 0, reason: "x" }, "invalid_amount"],
    [{ kind: "grant", amount: -5, reason: "x" }, "invalid_amount"],
    [{ kind: "grant", amount: 1.5, reason: "x" }, "invalid_amount"],
    [{ kind: "grant", amount: 1_000_000, reason: "x" }, "invalid_amount"],
    [{ kind: "admin_adjustment", amount: 0, reason: "x" }, "invalid_amount"],
    [{ kind: "grant", amount: 1, reason: "  " }, "reason_required"],
    [{ kind: "grant", amount: 1, reason: "x".repeat(301) }, "reason_too_long"],
  ])("refuse %o (%s)", (input, error) => {
    expect(validateAdminEntry(input)).toEqual({ ok: false, error });
  });

  it("accepte un ajustement négatif", () => {
    expect(validateAdminEntry({ kind: "admin_adjustment", amount: -2, reason: "Erreur" }).ok).toBe(
      true,
    );
  });
});
