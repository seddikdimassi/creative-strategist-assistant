# Creative Strategist Assistant

Un assistant qui aide un commerçant à préparer ses publicités : comprendre son produit, choisir un
client, choisir un angle, puis sortir des pubs à filmer et un plan de test. Premier marché : la
Tunisie (cosmétiques et compléments), avec la Derja tunisienne comme premier pack de langue.

_Open-source prototype of a creative strategy assistant for small merchants, built on Cloudflare
Workers. Code, comments and interface are in French._

> **Prototype.** Les deux parcours guidés tournent sur des données simulées : un seul produit
> d'exemple, **fictif** (Nour Éclat Net), et aucun appel à une IA. Le lien et la photo saisis ne
> sont pas lus. Les paquets gardent le nom de code interne `jalgha`.

## Ce que le dépôt contient

- **Parcours « Mes pubs »** en 4 étapes puis Résultats (`#/pub`) : Ton produit, Ton client, Ton
  angle, Tes pubs, et un calcul de Break Even pour le paiement à la livraison. Pensé pour le
  téléphone.
- **Parcours « Start Creative »** en 11 étapes (`#/creative`), plus détaillé.
- **Comptes et espaces de marque** : e-mail et mot de passe, isolation entre espaces testée.
- **Produit par URL** : lecture d'une page publique avec protections anti-SSRF, chat de
  découverte, brief versionné.
- **Briefs créatifs** derrière une interface de génération : générateur simulé par défaut,
  adaptateur Claude présent mais non activé.
- **Crédits** : journal en ajout seul, jamais de solde stocké.
- **Lexique** : écran de relecture à quatre yeux ; seules les entrées validées par des relecteurs
  natifs peuvent alimenter la génération.
- **Serveur MCP** en lecture seule, protégé par OAuth 2.1.
- **Bibliothèque créative** (formules, leviers, tons) et **pack marché** (budget publicitaire en $).

## Ce que le dépôt ne contient pas

- Aucune donnée de client, aucun contenu de lexique, aucun corpus : ces données vivent en base.
- Aucun secret. Les clés se posent avec `wrangler secret put`, jamais dans le dépôt.
- `packages/language-packs` ne contient qu'un **registre de sources** (adresse, licence, usage
  autorisé), pas les corpus eux-mêmes. Vérifiez chaque licence avant d'utiliser une source.

## Structure

```
apps/web                 React + Vite : écrans, parcours, relais vers l'API
workers/api              Hono : comptes, produits, découverte, briefs, crédits
workers/mcp              Serveur MCP (OAuth 2.1, Streamable HTTP sur /mcp)
packages/core            Logique métier en TypeScript pur, sans dépendance Cloudflare
packages/language-packs  Packs de langue ; tn-derja est le premier
packages/generators      Interface de génération d'image et de vidéo (préparée, sans fournisseur)
packages/db              Schéma et migrations D1 réversibles
packages/eval            Outil de test à l'aveugle (voir docs/TEST_AVEUGLE.md)
```

Décisions et périmètre : [docs/MVP_ARCHITECTURE.md](docs/MVP_ARCHITECTURE.md).

## Lancer en local

Il faut Node 22 ou plus récent et pnpm 10.

```bash
pnpm install
pnpm check          # format, lint, types, tests

# Une fois : secret local (ignoré par git) et base locale.
printf 'BETTER_AUTH_SECRET=%s\nBETTER_AUTH_URL=http://localhost:5173\n' "$(openssl rand -base64 48)" > workers/api/.dev.vars
(cd workers/api && pnpm exec wrangler d1 migrations apply DB --local)

# Puis, dans deux terminaux :
pnpm --filter @jalgha/api dev    # API sur http://localhost:8787
pnpm --filter @jalgha/web dev    # site sur http://localhost:5173 (relaie /api vers l'API)

# Facultatif : serveur MCP sur http://localhost:8788/mcp
printf 'MCP_PUBLIC_ORIGIN=http://localhost:8788\nSITE_URL=http://localhost:5173\n' > workers/mcp/.dev.vars
pnpm --filter @jalgha/mcp dev
```

## Déployer sur votre compte Cloudflare

Les fichiers `wrangler.jsonc` contiennent des valeurs à remplacer (adresse du site, identifiants de
la base D1 et de l'espace KV).

```bash
cd workers/api
pnpm exec wrangler d1 create jalgha --location weur    # recopier database_id dans wrangler.jsonc
pnpm exec wrangler d1 migrations apply DB --remote
openssl rand -base64 48 | pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler deploy
cd ../mcp
pnpm exec wrangler kv namespace create OAUTH_KV        # recopier l'identifiant dans wrangler.jsonc
pnpm exec wrangler deploy
cd ../.. && pnpm --filter @jalgha/web build
pnpm --filter @jalgha/api exec wrangler deploy --config ../../apps/web/wrangler.jsonc
```

## Règles du projet

Toute contribution les respecte ; les tests en vérifient une bonne partie.

- **Ne rien inventer** : ni expression, ni prix, ni performance, ni promesse, ni source.
- Chaque résultat porte un statut (`fact`, `claim`, `inference`, `hypothesis`, `unknown`) avec sa
  source, sa date et sa confiance (`packages/core/src/epistemic.ts`).
- `tenant_id` sur toute table métier ; l'autorisation est vérifiée et testée à chaque opération.
- Aucune expression en Derja n'est valide avant relecture par un locuteur natif.
- Promesses cosmétiques ou de santé : preuve liée et validation humaine ; aucun diagnostic ni
  résultat garanti.
- Lecture d'URL : HTTP(S) seulement, adresses privées, localhost et redirections bloqués.
- Crédits : journal en ajout seul (`purchase`, `grant`, `bonus`, `hold`, `capture`, `release`,
  `refund`, `expiry`, `admin_adjustment`), pas de solde négatif, pas de double débit.
- Journaux sans jeton, clé ni donnée personnelle.
- Aucun « gagnant » désigné sans performances mesurées.

## Contribuer

Ouvrez une issue avant un changement important. Une contribution passe `pnpm check` et reste
petite. En proposant du code, vous acceptez qu'il soit publié sous la licence du projet.

## Sécurité

Ne signalez pas une faille dans une issue publique : voir [SECURITY.md](SECURITY.md).

## Licence

Copyright (C) 2026 Seddik Dimassi.

Ce programme est un logiciel libre, distribué sous la licence
[GNU Affero General Public License, version 3](LICENSE). Si vous faites tourner une version
modifiée sur un serveur accessible à d'autres, vous devez leur proposer le code source de cette
version. Le programme est fourni sans aucune garantie.

Les polices Inter et Newsreader sont distribuées sous licence SIL Open Font License 1.1.
