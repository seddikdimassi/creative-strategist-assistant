-- Portefeuilles créatifs générés (persona → angle → sous-angle → concept → hook → mini-script).
-- Append-only : une ligne par génération, jamais modifiée. Le portefeuille complet est stocké ;
-- la vue freemium est calculée côté serveur à chaque lecture.

CREATE TABLE portfolio (
  id TEXT NOT NULL PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenant (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES product (id) ON DELETE CASCADE,
  -- Version du brief confirmé à partir de laquelle le portefeuille a été généré.
  brief_version INTEGER NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  -- 1 : fournisseur simulé, contenu à ne jamais présenter comme réel.
  simulated INTEGER NOT NULL CHECK (simulated IN (0, 1)),
  prompt_version TEXT NOT NULL,
  -- CreativePortfolio (JSON).
  portfolio TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cache_read_tokens INTEGER NOT NULL,
  cache_write_tokens INTEGER NOT NULL,
  -- Une même demande (double clic, nouvel essai réseau) ne génère qu'une fois.
  idempotency_key TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES "user" ("id"),
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX portfolio_product_idx ON portfolio (tenant_id, product_id, created_at);
