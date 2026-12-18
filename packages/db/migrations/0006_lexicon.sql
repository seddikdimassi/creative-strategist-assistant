-- Lexique PROPRIÉTAIRE des Language Packs (décision du 05/12/2026), relu par des locuteurs natifs.
-- Donnée de référence de la plateforme, pas une donnée de marque : pas de tenant_id. Lecture et
-- écriture réservées aux relecteurs désignés (REVIEWER_USER_IDS) et aux administrateurs ; seules
-- les entrées validées alimentent la génération. Les règles (quatre yeux, provenance) vivent dans
-- packages/language-packs/src/lexicon.ts ; la base garantit les invariants ci-dessous.

CREATE TABLE lexicon_entry (
  id TEXT NOT NULL PRIMARY KEY,
  pack_id TEXT NOT NULL,
  term TEXT NOT NULL,
  -- Forme de comparaison (NFC, minuscules, sans harakat ni tatweel) pour refuser les doublons.
  normalized TEXT NOT NULL,
  script TEXT NOT NULL CHECK (script IN ('arabic', 'latin', 'arabizi')),
  meaning_fr TEXT NOT NULL,
  register TEXT,
  -- Tableau JSON de régions du pack ; vide = tout le pays.
  regions TEXT NOT NULL DEFAULT '[]',
  sector TEXT NOT NULL CHECK (sector IN ('general', 'cosmetics', 'supplements')),
  example TEXT,
  origin TEXT NOT NULL CHECK (
    origin IN ('native_contribution', 'public_observation', 'licensed_source')
  ),
  source_id TEXT,
  evidence_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('proposed', 'validated', 'rejected')),
  version INTEGER NOT NULL DEFAULT 1,
  proposed_by TEXT NOT NULL,
  reviewed_by TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (origin <> 'licensed_source' OR source_id IS NOT NULL),
  CHECK (origin <> 'public_observation' OR evidence_url IS NOT NULL),
  -- Quatre yeux, garanti aussi par la base.
  CHECK (status <> 'validated' OR (reviewed_by IS NOT NULL AND reviewed_by <> proposed_by)),
  CHECK (status <> 'rejected' OR (reviewed_by IS NOT NULL AND review_note IS NOT NULL)),
  UNIQUE (pack_id, script, normalized)
);

CREATE INDEX lexicon_entry_status_idx ON lexicon_entry (pack_id, status, updated_at);

-- Historique en ajout seul : qui a proposé, modifié, validé ou rejeté, et l'état après l'action.
CREATE TABLE lexicon_event (
  id TEXT NOT NULL PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES lexicon_entry (id),
  action TEXT NOT NULL CHECK (action IN ('propose', 'edit', 'validate', 'reject')),
  actor_user_id TEXT NOT NULL,
  -- Version de l'entrée APRÈS l'action : une seule action par version (concurrence optimiste).
  version INTEGER NOT NULL,
  note TEXT,
  snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (entry_id, version)
);

CREATE TRIGGER lexicon_event_no_update BEFORE UPDATE ON lexicon_event
BEGIN
  SELECT RAISE(ABORT, 'lexicon_event est en ajout seul');
END;

CREATE TRIGGER lexicon_event_no_delete BEFORE DELETE ON lexicon_event
BEGIN
  SELECT RAISE(ABORT, 'lexicon_event est en ajout seul');
END;

-- Une entrée n'est jamais supprimée : on la rejette (son historique reste).
CREATE TRIGGER lexicon_entry_no_delete BEFORE DELETE ON lexicon_entry
BEGIN
  SELECT RAISE(ABORT, 'une entrée du lexique se rejette, elle ne se supprime pas');
END;
