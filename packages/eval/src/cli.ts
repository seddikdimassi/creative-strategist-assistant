/**
 * Test à l'aveugle, en ligne de commande (Node 24, sans compilation). Mode d'emploi :
 * docs/TEST_AVEUGLE.md.
 *
 *   node packages/eval/src/cli.ts candidat <portefeuille.json>
 *   node packages/eval/src/cli.ts preparer <paires.json> --sortie <dossier> [--juges 5] [--graine <texte>]
 *   node packages/eval/src/cli.ts depouiller <cle-secrete.json> <notes.csv>... [--rapport <fichier.md>]
 *
 * Outil INTERNE : aucune requête réseau, aucune donnée envoyée ailleurs.
 */
import type { PortfolioView } from "@jalgha/core";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  blankScoreRows,
  formatCandidate,
  judgeIds,
  parseScores,
  prepare,
  renderReport,
  renderSheet,
  score,
  validateCandidates,
  type BlindKey,
  type Candidate,
} from "./blind-test.ts";
import { csvRecords, formatCsv } from "./csv.ts";

class UsageError extends Error {}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--"))
    throw new UsageError(`Valeur manquante pour ${name}.`);
  args.splice(index, 2);
  return value;
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

/** Accepte la réponse de GET /api/v1/products/:id/portfolio ou directement la vue. */
function viewFrom(data: unknown): PortfolioView {
  const record = data as { portfolio?: { view?: PortfolioView }; angles?: unknown };
  const view = record.portfolio?.view ?? (record.angles ? (data as PortfolioView) : undefined);
  if (!view) throw new UsageError("Fichier non reconnu : portefeuille attendu (réponse de l'API).");
  return view;
}

/** Texte DERJA : un portefeuille (.json) mis au format normalisé, ou un texte (.txt) déjà normalisé. */
function derjaText(path: string): string {
  if (!path.endsWith(".json")) return readFileSync(path, "utf8").trim();
  const result = formatCandidate(viewFrom(readJson(path)));
  if (!result.ok) throw new UsageError(`${path} : ${result.error}`);
  return result.text;
}

function candidat(args: string[]): void {
  const [file] = args;
  if (!file) throw new UsageError("Fichier du portefeuille manquant.");
  process.stdout.write(`${derjaText(file)}\n`);
}

interface PairFile {
  readonly productId: string;
  readonly productLabel: string;
  readonly productUrl: string;
  readonly derja: string;
  readonly chatgpt: string;
}

function preparer(args: string[]): void {
  const out = option(args, "--sortie");
  const count = Number(option(args, "--juges") ?? "5");
  const seed = option(args, "--graine") ?? randomUUID();
  const [pairsPath] = args;
  if (!pairsPath || !out) throw new UsageError("Usage : preparer <paires.json> --sortie <dossier>");
  if (!Number.isInteger(count) || count < 1 || count > 50)
    throw new UsageError("--juges : 1 à 50.");
  if (existsSync(out) && readdirSync(out).length > 0) {
    throw new UsageError(`${out} existe et n'est pas vide : rien n'est écrasé.`);
  }
  const base = dirname(resolve(pairsPath));
  const pairs = readJson(pairsPath) as PairFile[];
  if (!Array.isArray(pairs)) throw new UsageError("paires.json : tableau attendu.");
  const candidates: Candidate[] = pairs.map((pair) => ({
    productId: pair.productId,
    productLabel: pair.productLabel,
    productUrl: pair.productUrl,
    derja: derjaText(resolve(base, pair.derja)),
    chatgpt: readFileSync(resolve(base, pair.chatgpt), "utf8").trim(),
  }));
  const problems = validateCandidates(candidates);
  if (problems.length > 0) throw new UsageError(problems.join("\n"));

  const { sheets, key } = prepare(candidates, judgeIds(count), seed, new Date().toISOString());
  mkdirSync(join(out, "fiches"), { recursive: true });
  mkdirSync(join(out, "notes"), { recursive: true });
  for (const sheet of sheets) {
    writeFileSync(join(out, "fiches", `${sheet.judge}.md`), renderSheet(sheet));
    writeFileSync(join(out, "notes", `${sheet.judge}.csv`), formatCsv(blankScoreRows(sheet)));
  }
  writeFileSync(join(out, "cle-secrete.json"), `${JSON.stringify(key, null, 2)}\n`);
  process.stdout.write(
    `${sheets.length} fiche(s) et fichier(s) de notes dans ${out}.\n` +
      `Graine : ${seed}\n` +
      `cle-secrete.json dit où est DERJA : ne JAMAIS la donner aux juges ni à la personne qui leur parle.\n`,
  );
}

function depouiller(args: string[]): void {
  const reportPath = option(args, "--rapport");
  const [keyPath, ...scoreFiles] = args;
  if (!keyPath || scoreFiles.length === 0) {
    throw new UsageError("Usage : depouiller <cle-secrete.json> <notes.csv>...");
  }
  const key = readJson(keyPath) as BlindKey;
  const records = scoreFiles.flatMap((file) => csvRecords(readFileSync(file, "utf8")));
  const { rows, problems } = parseScores(records);
  const report = renderReport(score(key, rows, problems));
  if (reportPath) writeFileSync(reportPath, report);
  process.stdout.write(report);
}

const COMMANDS: Readonly<Record<string, (args: string[]) => void>> = {
  candidat,
  preparer,
  depouiller,
};

const [command, ...rest] = process.argv.slice(2);
const run = command ? COMMANDS[command] : undefined;
try {
  if (!run)
    throw new UsageError("Commandes : candidat, preparer, depouiller (voir docs/TEST_AVEUGLE.md).");
  run(rest);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
