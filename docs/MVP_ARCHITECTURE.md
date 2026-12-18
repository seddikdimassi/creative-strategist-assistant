# DERJA Intelligence — MVP : décisions et architecture

> Version 0.1 — 05/12/2026. Source : PRD v1.1 + décisions validées avec Seddik.
> Les prix et quotas cités sont des ordres de grandeur **à vérifier** sur les grilles officielles.

## 1. Objectif du MVP
Prouver qu'à partir d'une URL produit, DERJA produit un brief créatif en Derja tunisienne **nettement meilleur que ChatGPT seul**.
- Premier testeur : Seddik, sur ses propres produits.
- Test décisif : comparaison à l'aveugle DERJA vs ChatGPT sur un vrai produit, jugée par ~5 Tunisiens.
- Vision internationale ; la Tunisie est le marché test. La Derja est le **premier Language Pack**, jamais codée en dur.

## 2. Périmètre
### Construit dans le MVP
1. Coller une URL produit (Converty / Shopify / autre page publique), avec validation anti-SSRF.
2. Extraction : JSON-LD Product, texte, prix/devise, variantes, images, ingrédients, bénéfices, offre, livraison, FAQ. Snapshot daté dans R2.
3. Chat de découverte : une question prioritaire à la fois, posée sur place dans le champ concerné (une information par question, réponses à cocher quand c'est possible) ; distingue confirmé par la page / confirmé par le client / inconnu.
4. Product Understanding Brief versionné, confirmé par le client. Cinq champs clés (cible, problème, différence, offre, interdits) suffisent pour générer ; les autres affinent sans bloquer. « Générer » vaut confirmation (correctif UX du 06/12/2026) : pas d'étape de confirmation à part, les versions s'enregistrent en silence.
5. Génération de briefs créatifs en Derja : persona → angle → sous-angle → concept → hook → mini-script.
6. Freemium : 1 buyer persona visible (les autres floutés), 1 angle (le plus fort et le plus sûr), 1 résultat complet. Le reste est payant.
7. Crédits : ledger append-only, crédits attribués **manuellement** (pas de paiement en ligne).
8. Serveur MCP avec les outils de lecture essentiels.

### Seulement préparé (interfaces, pas d'implémentation)
- Meta Ads (lecture seule `ads_read`), Creative Learning Engine, scoring, attribution.
- Studio image/vidéo : interface `CreativeGenerator` + adaptateurs, sans fournisseur branché.
- Paiement : prévoir un moyen local tunisien (Konnect / Flouci / D17, à vérifier) ou un paiement manuel.
- Admin complet (une page d'admin minimale suffit : tenants, crédits, jobs).

### Hors MVP
Pricing final, benchmarks agrégés, multi-pays actif, sync Shopify OAuth.

## 3. Différenciation vs ChatGPT
1. **Derja validée par des humains tunisiens**, avec registres (région, âge, cible).
2. **Méthode** : brief confirmé avant de générer, puis portefeuille structuré angle → sous-angle → hook avec plan de test.
3. Contexte marché local (paiement à la livraison, packs, objections typiques).
4. Plus tard : mémoire de performance (le vrai moat).

> À vérifier : l'affirmation « Meta demande angles et sous-angles » n'a pas de source officielle identifiée. Le lien connu est la poussée de Meta vers la diversité créative (Andromeda). Ne pas citer comme règle Meta sans source.

## 4. Architecture technique
| Couche | Choix | Raison |
|---|---|---|
| Langage | TypeScript strict | Un seul langage front/back |
| API | Hono sur Cloudflare Workers | Léger, rapide, déployé mondialement |
| MCP | Cloudflare Agents SDK, Streamable HTTP sur `/mcp`, OAuth | Chemin le plus court vers le MCP |
| Base de données | Cloudflare D1 | Suffisant pour le MVP ; migration possible vers Postgres (Neon) via Hyperdrive |
| Fichiers | Cloudflare R2 | Pas de frais de sortie (important pour la vidéo) |
| Jobs async | Cloudflare Queues | Extraction et générations |
| Recherche Derja | Cloudflare Vectorize | Recherche sémantique dans le lexique |
| Secrets | Cloudflare Secrets | Clés API côté serveur uniquement |
| Auth | Better Auth | Open source, gratuit, compatible Workers |
| Front | React + Vite, servi par Workers Static Assets (Pages est intégré à Workers) | Simple et gratuit |
| LLM | Claude API : Haiku (extraction), Sonnet (briefs) | Coût maîtrisé |

### Découpage
Pour le MVP : **2 Workers seulement** (`api` et `mcp`) + le front. On découpe davantage quand la charge le justifie.

```
apps/
  web/            # React + Vite (SaaS, chat, briefs)
workers/
  api/            # Hono : auth, produits, découverte, briefs, crédits
  mcp/            # Serveur MCP (outils lecture + écriture idempotente)
packages/
  core/           # Logique métier en TS pur, SANS dépendance Cloudflare
  language-packs/ # Derja = premier pack (lexique, registres, interdits, sources)
  generators/     # Interface CreativeGenerator (préparée, vide)
  db/             # Schéma + migrations D1 réversibles
```
Règle : la logique métier vit dans `packages/core`, séparée des bindings Cloudflare, pour limiter le verrouillage.

## 5. Règles non négociables (rappel)
- `tenant_id` sur chaque table métier ; tests d'isolation tenant.
- Chaque résultat marqué `fact` / `claim` / `inference` / `hypothesis` / `unknown`, avec source, date, confiance.
- Aucune expression Derja générée considérée comme valide avant revue humaine.
- Claims cosmétiques/santé : preuve liée, sinon blocage ou avertissement.
- Corpus LINAGORA : CC BY-SA 4.0, conserver attribution, révision, provenance. Réservé à l’évaluation et aux tests internes (décision du 05/12/2026, validation juridique en attente) ; le lexique client est propriétaire.
- OpenHiggsfield : référence UX uniquement, aucun code copié (pas de licence visible).
- Aucun secret, token ou PII dans les logs.
- Ledger de crédits append-only, pas de solde négatif, pas de double débit.

## 6. Coûts estimés du MVP (à vérifier)
| Poste | Estimation |
|---|---|
| Cloudflare Workers (plan payant) | ~5 $/mois |
| Domaine | ~10 $/an |
| Claude API pendant le test | 10 à 50 $/mois |
| **Total** | **< 60 $/mois** |
Repères : moins de 1 $ par produit complet (découverte + briefs) ; ~3 à 8 $ pour 50 briefs sur un produit grâce au cache de prompt.

## 7. Métriques du test
- % d'URLs extraites correctement.
- % de briefs confirmés.
- % de clics sur le contenu verrouillé.
- % d'intention de payer (seuil d'alerte : < 5 %).
- Victoire à l'aveugle DERJA vs ChatGPT.

## 8. Risques et décisions ouvertes
- **Nom** : nom public « Creative Strategist Assistant » depuis le PRD v2 (07/12/2026) ; « Jalgha » reste un nom de code interne, jamais affiché. Nom final à valider.
- **Données** : hébergement hors Tunisie, loi 2004-63 et INPDP → avis juridique avant d'ouvrir à des clients.
- **Cold start** du Learning Engine : peu de volume chez les petites marques.
- **Paiement local** à valider avant d'ouvrir le payant.
- **Relecteurs natifs** : qui valide la Derja, et à quel coût ?

## 9. Direction v2 : parcours « Start Creative » (07/12/2026)
Le PRD v2 (document interne, non publié) recentre le produit sur un assistant qui aide à choisir un angle avant de produire. Phase 1 : un prototype du parcours complet, avec des données simulées sur un seul exemple (Nour Éclat Net, produit fictif).
- Onze étapes : Mission, Analyse du produit, Diagnostic, Battlefield, Angle Lab, Creative Battle, Concept Builder (Creative North Star), Creative Prompt Engine, Budget & Portfolio, Launch Brief, Learning Round.
- Logique dans `packages/core/src/strategist`, écrans dans `apps/web/src/creative`, sessions enregistrées dans le navigateur.
- Rien n'est branché : ni IA, ni Meta Ads, ni paiement, ni génération d'image ou de vidéo, ni MCP, ni base de données.
- Les écrans du MVP (produit, brief, briefs créatifs) restent disponibles sous « Produits ».
- Décidé le 07/12/2026 : budget exclusivement en $, sans conversion en dinars (l'exemple en TND du PRD v2 ne s'applique pas).
- Décisions ouvertes : seuils des paliers de budget, répartition des gros budgets, volume minimal pour lire un test, lignes en Derja validées par un natif.

## 10. Creative Strategist v2 : parcours en 4 étapes (07/12/2026)
Le PRD « Creative Strategist v2 » et son design (documents internes, non publiés) remplacent les onze étapes par quatre étapes et un écran de résultats, pensés d'abord pour le téléphone. Construit et mis en ligne le 07/12/2026 (accord de Seddik, site seul redéployé).
- Étapes : Ton produit, Ton client, Ton angle (terrain, duel, cap et offre), Tes pubs (à filmer, à coller, plan de test), puis Résultats (Break Even en paiement à la livraison).
- Logique dans `packages/core/src/adrun`, écrans dans `apps/web/src/adrun`, textes dans `apps/web/src/adrun/locales/fr.json`, runs enregistrés dans le navigateur. Adresses : `#/pub` et `#/pub/<id>`.
- Le parcours en onze étapes reste disponible (`#/creative`, lien « Parcours détaillé ») ; il fournit l'exemple, les terrains, les angles et les règles de conformité au nouveau parcours.
- Toujours simulé : un seul exemple (Éclat Net, produit fictif), aucun appel à une IA, lien et photo non lus.
- Architecture inchangée malgré le PRD : React + Vite (pas d'Astro), Better Auth par mot de passe (pas d'OTP), `tenant_id` partout, aucune nouvelle ressource Cloudflare.
- Décidé par Seddik le 07/12/2026 : montants de l'interface en $ (le prix d'un produit dépend de la région des pubs et reste dans la devise de sa page) ; durée du test sans valeur fixe, selon le nombre de créas et d'angles, dans la limite de 30 jours.
- Écarts avec le PRD, encore à trancher : budget à parts égales (PRD : question ouverte 60/25/15) ; aucune ligne en Derja générée (PRD : générée par le modèle) ; enregistrement côté serveur (demande une migration D1).
- Non construit : saisie vocale, export PDF, storyboard, prompts image et vidéo, menu « type de strategist », traduction de l'interface en Derja (`locales/tn.json` vide).
