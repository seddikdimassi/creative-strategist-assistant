-- Annule 0006_lexicon.sql. Supprime le lexique et son historique (à exporter avant, si besoin).
DROP TRIGGER IF EXISTS lexicon_entry_no_delete;
DROP TRIGGER IF EXISTS lexicon_event_no_delete;
DROP TRIGGER IF EXISTS lexicon_event_no_update;
DROP INDEX IF EXISTS lexicon_entry_status_idx;
DROP TABLE IF EXISTS lexicon_event;
DROP TABLE IF EXISTS lexicon_entry;
