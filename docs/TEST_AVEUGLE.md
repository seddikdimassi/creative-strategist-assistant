# Test réel : DERJA contre ChatGPT seul, à l'aveugle

Objectif du MVP : prouver qu'à partir d'une URL produit, DERJA produit un brief créatif en Derja
**nettement meilleur** que ChatGPT seul, jugé à l'aveugle par des Tunisiens. Ce document fixe le
protocole **avant** le test. Les seuils de réussite ne se changent plus une fois les notes vues.

Outil : `packages/eval` (interne, aucune requête réseau). Tout se lance depuis la racine du dépôt.

## 0. Prérequis (bloquants)

- **Génération réelle activée.** Le générateur simulé ne mesure rien : l'outil refuse toute
  proposition marquée « [Derja simulée] ». Il faut brancher Claude (`LLM_PROVIDER=claude` et la
  clé en secret Cloudflare), ce qui **coûte** : accord explicite de Seddik avant. Volume : 5
  générations (une par produit), plus quelques essais. Le coût est à estimer avec les tarifs en
  vigueur le jour J.
- Migrations 0003 à 0005 appliquées sur la base distante et site redéployé, pour les mesures produit
  (§ 8) : accord explicite de Seddik avant.
- Rien de ce qui est produit pendant le test n'est publié ni utilisé en publicité : les phrases en
  Derja générées restent non validées tant qu'un natif ne les a pas relues (règle du projet).

## 1. Les 5 produits

- Cosmétiques ou compléments vendus en Tunisie, pages produit **publiques** (Converty, Shopify,
  autre). Varier les prix, les types de produit et les plateformes.
- Choisis et notés **avant** toute génération (URL, date, nom), jamais remplacés après avoir vu
  un résultat.
- Une seule personne joue « la marque » pour les 5 produits et prépare une fiche d'informations
  par produit (cible, problème résolu, preuves, offre, ton…). Ces informations servent **aux deux**
  côtés, mot pour mot : on mesure la méthode et la langue, pas un avantage d'information.

## 2. Proposition DERJA

1. Importer l'URL, répondre au chat de découverte avec la fiche d'informations, confirmer le brief.
2. Générer **une seule fois**, sans régénérer ni choisir la meilleure version.
3. Connecté au site, ouvrir `/api/v1/products/<id>/portfolio` dans le navigateur et enregistrer la
   réponse sous `pN-derja.json` (le contenu offert suffit : persona, angle, 3 hooks, mini-script).
4. Vérifier le texte qui sera montré aux juges :

   ```sh
   node packages/eval/src/cli.ts candidat pN-derja.json
   ```

## 3. Proposition ChatGPT seul

- Nouvelle conversation, mémoire et instructions personnalisées **désactivées**. Noter le modèle
  et la date.
- Coller l'invite ci-dessous, complétée avec le texte visible de la page et la **même** fiche
  d'informations. Garder la **première** réponse.

```text
Tu es expert en publicité vidéo pour les réseaux sociaux en Tunisie.

Produit : <nom>
Page produit : <URL>
Texte de la page :
"""
<texte visible de la page>
"""
Informations données par la marque :
<les réponses de la fiche d'informations, mot pour mot>

Propose UNE publicité vidéo courte (Facebook, Instagram, TikTok) pour le marché tunisien :
1. Une persona cible (nom court + description).
2. Un angle publicitaire (titre + promesse).
3. Trois hooks pour les premières secondes, en derja tunisienne, chacun avec sa traduction
   française.
4. Un mini-script de 15 à 30 secondes : pour chaque moment, le temps, l'image, la voix off en
   derja tunisienne (avec traduction française) et le texte à l'écran.
N'invente aucune caractéristique du produit. Aucune promesse de santé ni de résultat garanti.
```

## 4. Mise au même format

Une personne qui ne sera **pas** juge met la réponse de ChatGPT dans le format ci-dessous (celui
que produit la commande `candidat`) et l'enregistre sous `pN-chatgpt.txt`. Elle change la mise en
forme **seulement**, jamais le contenu ; elle retire ce qui trahit l'origine (« en tant qu'IA »…).
Si ChatGPT propose plusieurs options, garder la première.

```text
PERSONA : <nom> — <description>
ANGLE : <titre> — <promesse>
HOOKS :
1. <hook en derja>
   (fr) <traduction>
2. …
3. …
MINI-SCRIPT (<durée> s) :
- <temps> | Image : … | Voix : <derja> (fr : <traduction>) | Texte écran : …
```

## 5. Les juges

- Au moins **5** Tunisiens de langue maternelle, idéalement acheteurs média, vendeurs en ligne ou
  créateurs de contenu en cosmétique. Personne de l'équipe, personne qui connaît les outils
  utilisés.
- Pseudonymes J1 à J5 : aucune donnée personnelle dans les fichiers du test. Consentement oral
  ou écrit pour l'usage de leurs notes.
- Double aveugle : la personne qui détient `cle-secrete.json` ne parle pas aux juges ; la personne
  qui leur remet les fiches ne connaît pas la clé.
- Chaque juge travaille seul, sans discuter avec les autres, et note les 5 produits.

## 6. Préparer les fiches

`paires.json` (chemins relatifs à ce fichier) :

```json
[
  {
    "productId": "P1",
    "productLabel": "Sérum …",
    "productUrl": "https://…",
    "derja": "p1-derja.json",
    "chatgpt": "p1-chatgpt.txt"
  }
]
```

```sh
node packages/eval/src/cli.ts preparer paires.json --sortie test-aveugle --juges 5 --graine "<texte noté dans le compte rendu>"
```

Pour chaque juge, l'ordre des produits et le côté (A ou B) de chaque proposition sont tirés au
sort ; la même graine redonne le même tirage. Sortie : `fiches/J1.md`… (à remettre au juge),
`notes/J1.csv`… (à remplir), `cle-secrete.json` (à garder pour soi). L'outil refuse d'écraser un
dossier existant, une proposition simulée ou un texte qui trahit son origine.

## 7. Notation

Pour chaque produit, chaque proposition est notée de 1 à 5 sur :

| Colonne      | Critère                                                 |
| ------------ | ------------------------------------------------------- |
| `naturel`    | La Derja sonne naturelle, comme un Tunisien parle       |
| `marche`     | Adapté au marché et aux clients tunisiens               |
| `hooks`      | Les hooks donnent envie d'arrêter le défilement         |
| `credible`   | Crédible, sans promesse exagérée ni allégation de santé |
| `utilisable` | Utilisable tel quel pour tourner une vidéo demain       |

Puis `choix` : **A**, **B** ou **aucune** (« laquelle utiliseriez-vous ? »), et `A_erreurs` /
`B_erreurs` : nombre d'erreurs graves (mot faux ou choquant, promesse de santé ou de résultat
garanti).

Dépouillement :

```sh
node packages/eval/src/cli.ts depouiller test-aveugle/cle-secrete.json test-aveugle/notes/*.csv --rapport resultat.md
```

### Seuils de réussite (fixés avant le test)

DERJA est déclaré « nettement meilleur » seulement si **toutes** les conditions sont remplies :

1. DERJA préféré dans au moins **70 %** des jugements tranchés (« aucune » est exclu) ;
2. écart significatif : test du signe unilatéral exact, **p < 0,05** (avec 25 jugements tranchés,
   il faut au moins 18 préférences DERJA) ;
3. au moins **80 %** des juges (4 sur 5) préfèrent DERJA sur l'ensemble de leurs produits ;
4. moyenne DERJA sur `naturel` d'au moins **4 sur 5** ;
5. DERJA ne fait **pas plus d'erreurs graves** que ChatGPT seul ;
6. toutes les notes sont présentes et valides.

### Limites, à écrire dans le compte rendu

- 5 produits et 5 juges : un résultat indicatif, pas une preuve générale.
- Les jugements d'un même juge ne sont pas indépendants : le rapport donne le détail par juge et
  par produit.
- Le style peut trahir l'origine malgré le format commun : demander aux juges, après coup, s'ils
  pensent avoir reconnu une source.
- ChatGPT évolue : le résultat vaut pour le modèle et la date notés.

## 8. Mesures produit (en parallèle, dans l'application)

Écran **Administration** (`#/admin`, comptes listés dans `ADMIN_USER_IDS`), ou
`GET /api/v1/admin/metrics` :

| Mesure                      | Définition                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| Brief confirmé              | produits dont le brief a été confirmé ÷ produits importés                                     |
| Clic sur contenu verrouillé | produits avec au moins un clic sur un contenu verrouillé ou sur « Débloquer » ÷ produits ayant des briefs créatifs |
| Intention de payer          | utilisateurs ayant répondu « oui » ÷ utilisateurs ayant répondu                               |

L'intention de payer est une **question** posée honnêtement (« le paiement en ligne n'est pas
encore ouvert ») quand le solde ne suffit pas : c'est une déclaration, pas un achat. Les crédits
du test sont attribués à la main depuis l'écran Administration.

## 9. Déroulé conseillé

| Étape | Qui                  | Quoi                                                         |
| ----- | -------------------- | ------------------------------------------------------------ |
| J-3   | Seddik               | accord dépense API + migrations distantes ; choix des 5 produits |
| J-2   | « la marque »        | fiches d'informations ; propositions DERJA et ChatGPT        |
| J-2   | non-juge             | mise au même format ; `preparer`                             |
| J-1   | organisateur         | recrutement et consentement des juges                        |
| J     | juges                | notation, seuls, sans limite de temps stricte                |
| J+1   | détenteur de la clé  | `depouiller`, compte rendu avec les limites                  |
