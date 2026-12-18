/**
 * Crédits : ledger append-only (règles du projet, README.md). Jamais de solde stocké : le solde est la somme des écritures.
 *  - hold atomique avant un travail payant, capture au succès, release en échec ;
 *  - pas de solde négatif, pas de double débit (clé d'idempotence unique par espace) ;
 *  - crédits attribués à la main par un administrateur (pas de paiement en ligne au MVP).
 * Les garanties sous concurrence sont portées par la base (insertion conditionnelle, index uniques,
 * déclencheurs anti-modification) ; ce module définit les règles et les calculs.
 */

export const LEDGER_KINDS = [
  "purchase",
  "grant",
  "bonus",
  "hold",
  "capture",
  "release",
  "refund",
  "expiry",
  "admin_adjustment",
] as const;
export type LedgerKind = (typeof LEDGER_KINDS)[number];

/** Écritures qu'un administrateur peut saisir à la main. */
export const ADMIN_KINDS = ["grant", "bonus", "refund", "admin_adjustment"] as const;
export type AdminKind = (typeof ADMIN_KINDS)[number];

export interface LedgerEntry {
  readonly id: string;
  readonly tenantId: string;
  readonly kind: LedgerKind;
  /** Montant de l'écriture, toujours positif ; seul `admin_adjustment` peut être négatif. */
  readonly amount: number;
  /** Effet sur le solde disponible. */
  readonly delta: number;
  /** Écriture visée (hold d'une capture ou d'un release). */
  readonly refEntryId: string | null;
  /** Objet payé, ex. « portfolio:<id> ». */
  readonly subject: string | null;
  readonly idempotencyKey: string;
  readonly reason: string | null;
  readonly actorUserId: string | null;
  readonly createdAt: string;
}

/**
 * Coûts en crédits. PROVISOIRES : le prix des crédits et la grille finale sont hors MVP.
 * Ne jamais les présenter comme un tarif.
 */
export const CREDIT_COSTS = {
  /** Débloquer le portefeuille complet d'un produit. */
  unlock_portfolio: 1,
  /** Régénérer un portefeuille (la première génération d'un produit est gratuite). */
  regenerate_portfolio: 1,
} as const;

export const MAX_ADMIN_AMOUNT = 10_000;
export const MAX_REASON_LENGTH = 300;

/** Effet signé d'une écriture sur le solde disponible. */
export function deltaOf(kind: LedgerKind, amount: number): number {
  switch (kind) {
    case "purchase":
    case "grant":
    case "bonus":
    case "refund":
    case "release":
      return amount;
    case "hold":
    case "expiry":
      return -amount;
    case "capture":
      // Le hold a déjà retiré les crédits du disponible : la capture les rend définitifs.
      return 0;
    case "admin_adjustment":
      return amount;
  }
}

export interface Balance {
  /** Crédits utilisables maintenant. */
  readonly available: number;
  /** Crédits réservés par des holds ni capturés ni relâchés. */
  readonly held: number;
}

export function balanceOf(entries: readonly LedgerEntry[]): Balance {
  const settled = new Set(
    entries
      .filter((entry) => entry.kind === "capture" || entry.kind === "release")
      .map((entry) => entry.refEntryId),
  );
  return {
    available: entries.reduce((sum, entry) => sum + entry.delta, 0),
    held: entries
      .filter((entry) => entry.kind === "hold" && !settled.has(entry.id))
      .reduce((sum, entry) => sum + entry.amount, 0),
  };
}

export type AdminEntryError =
  "invalid_kind" | "invalid_amount" | "reason_required" | "reason_too_long";

/** Valide une écriture saisie par un administrateur. Le motif est obligatoire (audit). */
export function validateAdminEntry(input: {
  readonly kind: string;
  readonly amount: number;
  readonly reason: string;
}):
  | { readonly ok: true; readonly kind: AdminKind }
  | { readonly ok: false; readonly error: AdminEntryError } {
  if (!(ADMIN_KINDS as readonly string[]).includes(input.kind)) {
    return { ok: false, error: "invalid_kind" };
  }
  const kind = input.kind as AdminKind;
  const { amount } = input;
  const validAmount =
    Number.isInteger(amount) &&
    Math.abs(amount) <= MAX_ADMIN_AMOUNT &&
    (kind === "admin_adjustment" ? amount !== 0 : amount > 0);
  if (!validAmount) return { ok: false, error: "invalid_amount" };
  const reason = input.reason.trim();
  if (reason === "") return { ok: false, error: "reason_required" };
  if (reason.length > MAX_REASON_LENGTH) return { ok: false, error: "reason_too_long" };
  return { ok: true, kind };
}
