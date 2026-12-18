import type { PortfolioView } from "@jalgha/core";

/**
 * Test à l'aveugle DERJA contre ChatGPT seul (objectif du MVP, docs/TEST_AVEUGLE.md).
 * Outil INTERNE : rien ici n'est servi aux clients ni via le MCP.
 *
 * Seuils fixés AVANT le test (pré-enregistrés) : les changer après avoir vu les notes
 * invaliderait le résultat.
 */

export const CRITERIA = ["naturel", "marche", "hooks", "credible", "utilisable"] as const;
export type Criterion = (typeof CRITERIA)[number];

export const CRITERIA_LABELS: Readonly<Record<Criterion, string>> = {
  naturel: "La Derja sonne naturelle, comme un Tunisien parle vraiment",
  marche: "Adapté au marché et aux clients tunisiens",
  hooks: "Les hooks donnent envie d'arrêter le défilement",
  credible: "Crédible, sans promesse exagérée ni allégation de santé",
  utilisable: "Utilisable tel quel pour tourner une vidéo demain",
};

export const SUCCESS = {
  /** Part des jugements tranchés où DERJA est préféré. */
  minPreference: 0.7,
  /** Test du signe unilatéral (binomial exact, p = 0,5). */
  maxPValue: 0.05,
  /** Part des juges qui préfèrent DERJA sur l'ensemble de leurs produits. */
  minJudgeShare: 0.8,
  /** Moyenne DERJA sur le critère « naturel » (1 à 5). */
  minNaturalness: 4,
} as const;

/** Marque des contenus du générateur simulé : un test sur ces contenus ne mesure rien. */
export const SIMULATED_MARKER = "[Derja simulée]";

/** Mots qui trahiraient l'origine d'une proposition et casseraient l'aveugle. */
const BLINDING_LEAKS =
  /\b(derja intelligence|chatgpt|openai|gpt-?\d|claude|anthropic|en tant qu'ia|as an ai)\b/i;

export interface Candidate {
  readonly productId: string;
  readonly productLabel: string;
  readonly productUrl: string;
  /** Proposition DERJA, au format normalisé. */
  readonly derja: string;
  /** Proposition ChatGPT seul, au même format normalisé. */
  readonly chatgpt: string;
}

export type Side = "A" | "B";

export interface SheetItem {
  readonly position: number;
  readonly productId: string;
  readonly productLabel: string;
  readonly productUrl: string;
  readonly A: string;
  readonly B: string;
}

export interface JudgeSheet {
  readonly judge: string;
  readonly items: readonly SheetItem[];
}

export interface KeyEntry {
  readonly judge: string;
  readonly productId: string;
  /** Côté où se trouve la proposition DERJA. */
  readonly derja: Side;
}

export interface BlindKey {
  readonly seed: string;
  readonly createdAt: string;
  readonly entries: readonly KeyEntry[];
}

// ---------------------------------------------------------------------------------------------
// Tirage reproductible
// ---------------------------------------------------------------------------------------------

/** FNV-1a 32 bits : graine texte → entier. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) : même graine, même tirage. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

/** Juges pseudonymes : aucune donnée personnelle dans les fichiers du test. */
export const judgeIds = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `J${index + 1}`);

// ---------------------------------------------------------------------------------------------
// Préparation
// ---------------------------------------------------------------------------------------------

export function validateCandidates(candidates: readonly Candidate[]): string[] {
  const problems: string[] = [];
  if (candidates.length === 0) problems.push("Aucun produit.");
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const id = candidate.productId;
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id))
      problems.push(`Identifiant de produit invalide : « ${id} ».`);
    if (seen.has(id)) problems.push(`Produit en double : ${id}.`);
    seen.add(id);
    for (const [label, text] of [
      ["DERJA", candidate.derja],
      ["ChatGPT", candidate.chatgpt],
    ] as const) {
      if (text.trim() === "") problems.push(`${id} : proposition ${label} vide.`);
      if (text.includes(SIMULATED_MARKER)) {
        problems.push(
          `${id} : la proposition ${label} vient du générateur simulé. Le test exige la génération réelle.`,
        );
      }
      const leak = BLINDING_LEAKS.exec(text);
      if (leak) {
        problems.push(`${id} : la proposition ${label} révèle son origine (« ${leak[0]} »).`);
      }
    }
  }
  return problems;
}

/**
 * Tire, pour chaque juge, l'ordre des produits et le côté (A ou B) de chaque proposition.
 * La clé ne doit jamais être transmise aux juges.
 */
export function prepare(
  candidates: readonly Candidate[],
  judges: readonly string[],
  seed: string,
  now: string,
): { readonly sheets: JudgeSheet[]; readonly key: BlindKey } {
  const random = mulberry32(hashSeed(seed));
  const entries: KeyEntry[] = [];
  const sheets = judges.map((judge) => {
    const items = shuffle(candidates, random).map((candidate, index) => {
      const derja: Side = random() < 0.5 ? "A" : "B";
      entries.push({ judge, productId: candidate.productId, derja });
      return {
        position: index + 1,
        productId: candidate.productId,
        productLabel: candidate.productLabel,
        productUrl: candidate.productUrl,
        A: derja === "A" ? candidate.derja : candidate.chatgpt,
        B: derja === "A" ? candidate.chatgpt : candidate.derja,
      };
    });
    return { judge, items };
  });
  return { sheets, key: { seed, createdAt: now, entries } };
}

// ---------------------------------------------------------------------------------------------
// Proposition DERJA au format normalisé
// ---------------------------------------------------------------------------------------------

/**
 * Met au format normalisé le résultat complet offert (persona, angle, 3 hooks, mini-script) d'un
 * portefeuille, tel que l'API le renvoie. Refuse un portefeuille simulé.
 */
export function formatCandidate(
  view: PortfolioView,
): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string } {
  if (view.meta.simulated) {
    return { ok: false, error: "Portefeuille simulé : le test exige la génération réelle." };
  }
  const angles = view.angles.filter((angle) => !angle.locked);
  const angle = angles.find((a) => a.id === view.freeAngleId) ?? angles[0];
  if (!angle || angle.locked) return { ok: false, error: "Aucun angle visible." };
  const persona = view.personas.find((p) => !p.locked && p.id === angle.personaId);
  const sub = angle.subAngles.find((s) => !s.locked);
  const concept = sub && !sub.locked ? sub.concepts.find((c) => !c.locked) : undefined;
  if (!persona || persona.locked || !concept || concept.locked) {
    return { ok: false, error: "Résultat complet introuvable (persona ou concept verrouillé)." };
  }
  const lines = [
    `PERSONA : ${persona.label} — ${persona.description}`,
    `ANGLE : ${angle.title} — ${angle.promise}`,
    "HOOKS :",
    ...concept.hooks.flatMap((hook, index) => [
      `${index + 1}. ${hook.text}`,
      `   (fr) ${hook.translationFr}`,
    ]),
    `MINI-SCRIPT (${concept.miniScript.durationSeconds} s) :`,
    ...concept.miniScript.beats.map(
      (beat) =>
        `- ${beat.timing} | Image : ${beat.visual} | Voix : ${beat.voiceover} (fr : ${beat.translationFr}) | Texte écran : ${beat.onScreenText}`,
    ),
  ];
  return { ok: true, text: lines.join("\n") };
}

// ---------------------------------------------------------------------------------------------
// Fiches des juges
// ---------------------------------------------------------------------------------------------

export function renderSheet(sheet: JudgeSheet): string {
  const blocks = sheet.items.map(
    (item) => `## Produit ${item.position} — ${item.productLabel}

Page produit : ${item.productUrl}

### Proposition A

\`\`\`text
${item.A}
\`\`\`

### Proposition B

\`\`\`text
${item.B}
\`\`\`
`,
  );
  return `# Fiche d'évaluation — juge ${sheet.judge}

Pour chaque produit, lisez la page puis les deux propositions de publicité vidéo.
Notez chaque proposition de 1 (très mauvais) à 5 (excellent) sur :

${CRITERIA.map((c) => `- **${c}** : ${CRITERIA_LABELS[c]}`).join("\n")}

Puis indiquez laquelle vous utiliseriez (**A**, **B**, ou **aucune**), et le nombre d'erreurs
graves de chaque proposition (mot faux ou choquant, promesse de santé ou de résultat garanti).
Reportez vos réponses dans votre fichier de notes, une ligne par produit.

Ne cherchez pas à deviner d'où viennent les propositions : jugez seulement ce que vous lisez.

${blocks.join("\n")}`;
}

export const SCORE_COLUMNS = [
  "juge",
  "produit",
  "choix",
  ...CRITERIA.map((c) => `A_${c}`),
  ...CRITERIA.map((c) => `B_${c}`),
  "A_erreurs",
  "B_erreurs",
  "commentaire",
] as const;

/** Fichier de notes à remplir : une ligne par produit, dans l'ordre de la fiche. */
export function blankScoreRows(sheet: JudgeSheet): string[][] {
  return [
    [...SCORE_COLUMNS],
    ...sheet.items.map((item) => [
      sheet.judge,
      item.productId,
      ...Array.from({ length: SCORE_COLUMNS.length - 2 }, () => ""),
    ]),
  ];
}

// ---------------------------------------------------------------------------------------------
// Dépouillement
// ---------------------------------------------------------------------------------------------

export interface ScoreRow {
  readonly judge: string;
  readonly productId: string;
  readonly choice: Side | "none";
  readonly scores: Readonly<Record<Side, Readonly<Record<Criterion, number>>>>;
  readonly errors: Readonly<Record<Side, number>>;
}

const CHOICES: Readonly<Record<string, Side | "none">> = {
  a: "A",
  b: "B",
  aucune: "none",
  aucun: "none",
  none: "none",
};

export function parseScores(records: readonly Record<string, string>[]): {
  readonly rows: ScoreRow[];
  readonly problems: string[];
} {
  const rows: ScoreRow[] = [];
  const problems: string[] = [];
  records.forEach((record, index) => {
    const where = `ligne ${index + 2} (${record["juge"] ?? "?"}/${record["produit"] ?? "?"})`;
    const choice = CHOICES[(record["choix"] ?? "").toLowerCase()];
    if (!choice) {
      problems.push(`${where} : choix « ${record["choix"] ?? ""} » invalide (A, B ou aucune).`);
      return;
    }
    const read = (column: string, min: number, max: number): number | null => {
      const raw = record[column] ?? "";
      const value = Number(raw);
      if (raw === "" || !Number.isInteger(value) || value < min || value > max) {
        problems.push(`${where} : ${column} = « ${raw} » (entier de ${min} à ${max} attendu).`);
        return null;
      }
      return value;
    };
    const side = (s: Side) =>
      Object.fromEntries(CRITERIA.map((c) => [c, read(`${s}_${c}`, 1, 5)])) as Record<
        Criterion,
        number | null
      >;
    const a = side("A");
    const b = side("B");
    const errorsA = read("A_erreurs", 0, 50);
    const errorsB = read("B_erreurs", 0, 50);
    const complete = (s: Record<Criterion, number | null>): s is Record<Criterion, number> =>
      CRITERIA.every((c) => s[c] !== null);
    if (!complete(a) || !complete(b) || errorsA === null || errorsB === null) return;
    rows.push({
      judge: record["juge"] ?? "",
      productId: record["produit"] ?? "",
      choice,
      scores: { A: a, B: b },
      errors: { A: errorsA, B: errorsB },
    });
  });
  return { rows, problems };
}

/** P(X ≥ k) pour X ~ Binomiale(n, 1/2) : test du signe unilatéral exact. */
export function binomialTail(k: number, n: number): number {
  if (n === 0) return 1;
  let pmf = Math.pow(0.5, n);
  let tail = 0;
  for (let i = 0; i <= n; i += 1) {
    if (i >= k) tail += pmf;
    pmf = (pmf * (n - i)) / (i + 1);
  }
  return Math.min(1, tail);
}

export interface Tally {
  readonly derja: number;
  readonly chatgpt: number;
  readonly ties: number;
}

export interface Check {
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface BlindReport {
  readonly judgments: number;
  readonly overall: Tally;
  /** Part des jugements tranchés où DERJA est préféré ; `null` sans jugement tranché. */
  readonly preference: number | null;
  readonly pValue: number;
  readonly means: Readonly<Record<"derja" | "chatgpt", Readonly<Record<Criterion, number | null>>>>;
  readonly errors: Readonly<Record<"derja" | "chatgpt", number>>;
  readonly byJudge: Readonly<Record<string, Tally>>;
  readonly byProduct: Readonly<Record<string, Tally>>;
  readonly checks: readonly Check[];
  readonly problems: readonly string[];
  /** Vrai seulement si toutes les notes sont présentes, valides, et tous les seuils atteints. */
  readonly passed: boolean;
}

const emptyTally = (): { derja: number; chatgpt: number; ties: number } => ({
  derja: 0,
  chatgpt: 0,
  ties: 0,
});

const pct = (value: number | null): string =>
  value === null ? "—" : `${Math.round(value * 1000) / 10} %`;

export function score(
  key: BlindKey,
  rows: readonly ScoreRow[],
  parseProblems: readonly string[] = [],
): BlindReport {
  const problems = [...parseProblems];
  const keyOf = new Map(key.entries.map((entry) => [`${entry.judge}|${entry.productId}`, entry]));
  const seen = new Set<string>();
  const used: { row: ScoreRow; derja: Side }[] = [];
  for (const row of rows) {
    const id = `${row.judge}|${row.productId}`;
    const entry = keyOf.get(id);
    if (!entry) {
      problems.push(`Note sans correspondance dans la clé : ${row.judge}/${row.productId}.`);
    } else if (seen.has(id)) {
      problems.push(`Note en double : ${row.judge}/${row.productId}.`);
    } else {
      seen.add(id);
      used.push({ row, derja: entry.derja });
    }
  }
  for (const entry of key.entries) {
    if (!seen.has(`${entry.judge}|${entry.productId}`)) {
      problems.push(`Note manquante : ${entry.judge}/${entry.productId}.`);
    }
  }

  const overall = emptyTally();
  const byJudge: Record<string, ReturnType<typeof emptyTally>> = {};
  const byProduct: Record<string, ReturnType<typeof emptyTally>> = {};
  const sums = {
    derja: Object.fromEntries(CRITERIA.map((c) => [c, 0])) as Record<Criterion, number>,
    chatgpt: Object.fromEntries(CRITERIA.map((c) => [c, 0])) as Record<Criterion, number>,
  };
  const errors = { derja: 0, chatgpt: 0 };

  for (const { row, derja } of used) {
    const other: Side = derja === "A" ? "B" : "A";
    const outcome = row.choice === "none" ? "ties" : row.choice === derja ? "derja" : "chatgpt";
    for (const tally of [
      overall,
      (byJudge[row.judge] ??= emptyTally()),
      (byProduct[row.productId] ??= emptyTally()),
    ]) {
      tally[outcome] += 1;
    }
    for (const c of CRITERIA) {
      sums.derja[c] += row.scores[derja][c];
      sums.chatgpt[c] += row.scores[other][c];
    }
    errors.derja += row.errors[derja];
    errors.chatgpt += row.errors[other];
  }

  const n = used.length;
  const mean = (s: Record<Criterion, number>) =>
    Object.fromEntries(CRITERIA.map((c) => [c, n === 0 ? null : s[c] / n])) as Record<
      Criterion,
      number | null
    >;
  const means = { derja: mean(sums.derja), chatgpt: mean(sums.chatgpt) };
  const decided = overall.derja + overall.chatgpt;
  const preference = decided === 0 ? null : overall.derja / decided;
  const pValue = binomialTail(overall.derja, decided);
  const judges = Object.values(byJudge);
  const judgesForDerja = judges.filter((t) => t.derja > t.chatgpt).length;
  const judgeShare = judges.length === 0 ? null : judgesForDerja / judges.length;
  const naturalness = means.derja.naturel;

  const checks: Check[] = [
    {
      label: `DERJA préféré dans au moins ${pct(SUCCESS.minPreference)} des jugements tranchés`,
      passed: preference !== null && preference >= SUCCESS.minPreference,
      detail: `${overall.derja} sur ${decided} (${pct(preference)}), ${overall.ties} sans préférence`,
    },
    {
      label: `Écart significatif (test du signe unilatéral, p < ${SUCCESS.maxPValue})`,
      passed: decided > 0 && pValue < SUCCESS.maxPValue,
      detail: `p = ${pValue.toFixed(4)}`,
    },
    {
      label: `Au moins ${pct(SUCCESS.minJudgeShare)} des juges préfèrent DERJA`,
      passed: judgeShare !== null && judgeShare >= SUCCESS.minJudgeShare,
      detail: `${judgesForDerja} juge(s) sur ${judges.length}`,
    },
    {
      label: `Derja jugée naturelle : moyenne DERJA ≥ ${SUCCESS.minNaturalness} sur 5`,
      passed: naturalness !== null && naturalness >= SUCCESS.minNaturalness,
      detail: `DERJA ${naturalness?.toFixed(2) ?? "—"}, ChatGPT ${means.chatgpt.naturel?.toFixed(2) ?? "—"}`,
    },
    {
      label: "Pas plus d'erreurs graves que ChatGPT",
      passed: errors.derja <= errors.chatgpt,
      detail: `DERJA ${errors.derja}, ChatGPT ${errors.chatgpt}`,
    },
  ];

  return {
    judgments: n,
    overall,
    preference,
    pValue,
    means,
    errors,
    byJudge,
    byProduct,
    checks,
    problems,
    passed: problems.length === 0 && checks.every((check) => check.passed),
  };
}

export function renderReport(report: BlindReport): string {
  const tallyRows = (tallies: Readonly<Record<string, Tally>>) =>
    Object.entries(tallies)
      .sort(([a], [b]) => a.localeCompare(b, "fr", { numeric: true }))
      .map(([id, t]) => `| ${id} | ${t.derja} | ${t.chatgpt} | ${t.ties} |`)
      .join("\n");
  const fmt = (value: number | null) => (value === null ? "—" : value.toFixed(2));
  return `# Résultat du test à l'aveugle

**Verdict : ${report.passed ? "SEUILS ATTEINTS" : "SEUILS NON ATTEINTS"}**${
    report.problems.length > 0 ? " (notes incomplètes ou invalides : voir plus bas)" : ""
  }

${report.judgments} jugement(s) dépouillé(s). Échantillon petit : résultat indicatif, pas une preuve
générale. Les jugements d'un même juge ne sont pas indépendants : regarder aussi le détail par juge.

## Seuils fixés avant le test

${report.checks.map((c) => `- ${c.passed ? "✅" : "❌"} ${c.label} — ${c.detail}`).join("\n")}

## Notes moyennes (1 à 5)

| Critère | DERJA | ChatGPT seul |
| --- | --- | --- |
${CRITERIA.map((c) => `| ${CRITERIA_LABELS[c]} | ${fmt(report.means.derja[c])} | ${fmt(report.means.chatgpt[c])} |`).join("\n")}

Erreurs graves relevées : DERJA ${report.errors.derja}, ChatGPT seul ${report.errors.chatgpt}.

## Par juge

| Juge | DERJA | ChatGPT seul | Aucune |
| --- | --- | --- | --- |
${tallyRows(report.byJudge)}

## Par produit

| Produit | DERJA | ChatGPT seul | Aucune |
| --- | --- | --- | --- |
${tallyRows(report.byProduct)}
${
  report.problems.length > 0
    ? `\n## Problèmes à corriger avant de conclure\n\n${report.problems.map((p) => `- ${p}`).join("\n")}\n`
    : ""
}`;
}
