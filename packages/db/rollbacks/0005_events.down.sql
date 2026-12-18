-- Annule 0005_events.sql. Supprime les événements de mesure.
DROP INDEX IF EXISTS product_event_kind_idx;
DROP INDEX IF EXISTS product_event_tenant_idx;
DROP TABLE IF EXISTS product_event;
