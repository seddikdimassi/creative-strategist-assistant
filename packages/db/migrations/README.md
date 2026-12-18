# Migrations D1

- Format Wrangler : `NNNN_description.sql`, appliquées via `wrangler d1 migrations apply` (jamais sans autorisation en remote).
- Chaque migration a un rollback : `../rollbacks/NNNN_description.down.sql`. Les rollbacks vivent dans un dossier séparé,
  car Wrangler applique tous les fichiers `.sql` du dossier de migrations : un `.down.sql` placé ici serait exécuté.
- Toute table métier a une colonne `tenant_id NOT NULL` + index, et un test d'isolation tenant.
- Le ledger de crédits est append-only (pas d'UPDATE/DELETE sur les mouvements).

| Migration        | Contenu                                                            |
| ---------------- | ------------------------------------------------------------------ |
| `0001_auth`      | Comptes, sessions, mots de passe hachés (schéma Better Auth).      |
| `0002_workspace` | Espace (tenant), membres, produits, versions de brief append-only. |
