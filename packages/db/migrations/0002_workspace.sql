-- Espace (tenant), membres, produits et versions de brief.
-- Règle : toute table métier porte `tenant_id NOT NULL` + index ; toute requête filtre sur `tenant_id`.

CREATE TABLE tenant (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL,
  site_url TEXT,
  created_by TEXT NOT NULL REFERENCES "user" ("id"),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE tenant_member (
  tenant_id TEXT NOT NULL REFERENCES tenant (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, user_id)
);

-- MVP : un seul espace par utilisateur (garantie au niveau de la base, à lever par migration plus tard).
CREATE UNIQUE INDEX tenant_member_user_unique ON tenant_member (user_id);

CREATE TABLE product (
  id TEXT NOT NULL PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenant (id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  name TEXT,
  -- ProductExtraction (JSON) : ce que la page affichait, avec statut, source, date et confiance par champ.
  extraction TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES "user" ("id"),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX product_tenant_idx ON product (tenant_id, updated_at);

-- Versions du Product Understanding Brief : append-only, une ligne par version.
CREATE TABLE brief_version (
  id TEXT NOT NULL PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenant (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES product (id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  state TEXT NOT NULL,
  -- ProductBrief (JSON).
  brief TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES "user" ("id"),
  created_at TEXT NOT NULL,
  UNIQUE (product_id, version)
);

CREATE INDEX brief_version_tenant_idx ON brief_version (tenant_id, product_id, version);
