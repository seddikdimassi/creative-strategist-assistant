-- Ledger de crédits, append-only (règles du projet, README.md). Jamais de solde stocké : solde = SUM(delta).
-- Garanties portées par la base :
--  - aucune modification ni suppression d'écriture (déclencheurs) ;
--  - pas de double débit : clé d'idempotence unique par espace ;
--  - un hold n'est capturé ou relâché qu'une fois (index unique sur l'écriture visée) ;
--  - un déblocage n'est payé qu'une fois par objet (index unique partiel) ;
--  - pas de solde négatif : les débits sont des INSERT … SELECT … WHERE solde suffisant (voir le code).

CREATE TABLE credit_ledger (
  id TEXT NOT NULL PRIMARY KEY,
  -- Pas de cascade : un espace qui a un historique de crédits ne se supprime pas sans décision.
  tenant_id TEXT NOT NULL REFERENCES tenant (id),
  kind TEXT NOT NULL CHECK (
    kind IN ('purchase', 'grant', 'bonus', 'hold', 'capture', 'release', 'refund', 'expiry', 'admin_adjustment')
  ),
  amount INTEGER NOT NULL,
  -- Effet sur le solde disponible (hold : -amount, release : +amount, capture : 0…).
  delta INTEGER NOT NULL,
  ref_entry_id TEXT REFERENCES credit_ledger (id),
  -- Objet payé, ex. « unlock:portfolio:<id> ».
  subject TEXT,
  idempotency_key TEXT NOT NULL,
  reason TEXT,
  -- Auteur (administrateur ou membre) ; sans clé étrangère pour survivre à la suppression d'un compte.
  actor_user_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key),
  CHECK ((kind IN ('capture', 'release')) = (ref_entry_id IS NOT NULL)),
  CHECK (kind = 'admin_adjustment' OR amount > 0),
  CHECK (amount <> 0)
);

CREATE INDEX credit_ledger_tenant_idx ON credit_ledger (tenant_id, created_at);

CREATE UNIQUE INDEX credit_ledger_settle_once ON credit_ledger (ref_entry_id)
  WHERE ref_entry_id IS NOT NULL;

CREATE UNIQUE INDEX credit_ledger_unlock_once ON credit_ledger (tenant_id, subject)
  WHERE kind = 'capture' AND subject LIKE 'unlock:%';

CREATE TRIGGER credit_ledger_no_update BEFORE UPDATE ON credit_ledger
BEGIN
  SELECT RAISE(ABORT, 'credit_ledger est append-only');
END;

CREATE TRIGGER credit_ledger_no_delete BEFORE DELETE ON credit_ledger
BEGIN
  SELECT RAISE(ABORT, 'credit_ledger est append-only');
END;
