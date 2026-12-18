-- Annule 0004_credits.sql. ATTENTION : supprime l'historique des crédits (à exporter avant, hors local).
DROP TRIGGER IF EXISTS credit_ledger_no_delete;
DROP TRIGGER IF EXISTS credit_ledger_no_update;
DROP INDEX IF EXISTS credit_ledger_unlock_once;
DROP INDEX IF EXISTS credit_ledger_settle_once;
DROP INDEX IF EXISTS credit_ledger_tenant_idx;
DROP TABLE IF EXISTS credit_ledger;
