-- Annule 0002_workspace.sql. Supprime espaces, produits et briefs.
DROP INDEX IF EXISTS brief_version_tenant_idx;
DROP TABLE IF EXISTS brief_version;
DROP INDEX IF EXISTS product_tenant_idx;
DROP TABLE IF EXISTS product;
DROP INDEX IF EXISTS tenant_member_user_unique;
DROP TABLE IF EXISTS tenant_member;
DROP TABLE IF EXISTS tenant;
