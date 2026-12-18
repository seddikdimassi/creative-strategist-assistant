-- Événements de mesure du test (MVP §7) : clics sur le contenu verrouillé, intention de payer.
-- Aucune donnée personnelle au-delà de l'utilisateur et de l'espace ; aucun contenu client.

CREATE TABLE product_event (
  id TEXT NOT NULL PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenant (id) ON DELETE CASCADE,
  product_id TEXT REFERENCES product (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (
    kind IN ('locked_content_click', 'unlock_click', 'pay_intent_yes', 'pay_intent_no')
  ),
  -- Élément visé, ex. « persona:p2 », « angle:a3 », « portfolio:<id> ».
  target TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX product_event_tenant_idx ON product_event (tenant_id, kind, created_at);
CREATE INDEX product_event_kind_idx ON product_event (kind, created_at);
