import {
  allowRecommendations,
  answerQuestion,
  confirmBrief,
  createMockLlmProvider,
  extractProduct,
  generatePortfolio,
  portfolioView,
  skipRemainingQuestions,
  startDiscovery,
  type CreativePortfolio,
  type ProductBrief,
} from "@jalgha/core";
import { describe, expect, it } from "vitest";
import {
  binomialTail,
  blankScoreRows,
  CRITERIA,
  formatCandidate,
  judgeIds,
  parseScores,
  prepare,
  renderReport,
  renderSheet,
  score,
  SIMULATED_MARKER,
  validateCandidates,
  type Candidate,
  type ScoreRow,
  type Side,
} from "./blind-test.ts";
import { csvRecords, formatCsv, parseCsv } from "./csv.ts";

const NOW = "2026-12-06T09:00:00.000Z";

const candidates: Candidate[] = Array.from({ length: 5 }, (_, index) => ({
  productId: `P${index + 1}`,
  productLabel: `Produit ${index + 1}`,
  productUrl: `https://boutique.example.tn/p${index + 1}`,
  derja: `PERSONA : cible ${index + 1}\nHOOKS :\n1. hook derja ${index + 1}`,
  chatgpt: `PERSONA : autre cible ${index + 1}\nHOOKS :\n1. hook concurrent ${index + 1}`,
}));
const JUDGES = judgeIds(5);

describe("préparation", () => {
  it("est reproductible avec la même graine et différente avec une autre", () => {
    const a = prepare(candidates, JUDGES, "graine-1", NOW);
    const b = prepare(candidates, JUDGES, "graine-1", NOW);
    const c = prepare(candidates, JUDGES, "graine-2", NOW);
    expect(b).toEqual(a);
    expect(c.key.entries).not.toEqual(a.key.entries);
  });

  it("chaque juge voit chaque produit une fois, et la clé dit où est DERJA", () => {
    const { sheets, key } = prepare(candidates, JUDGES, "graine-1", NOW);
    expect(key.entries).toHaveLength(25);
    const sides = new Set(key.entries.map((entry) => entry.derja));
    expect(sides).toEqual(new Set(["A", "B"]));
    for (const sheet of sheets) {
      expect(sheet.items.map((item) => item.productId).sort()).toEqual([
        "P1",
        "P2",
        "P3",
        "P4",
        "P5",
      ]);
      for (const item of sheet.items) {
        const entry = key.entries.find(
          (e) => e.judge === sheet.judge && e.productId === item.productId,
        );
        const source = candidates.find((cand) => cand.productId === item.productId);
        expect(entry && item[entry.derja]).toBe(source?.derja);
      }
    }
  });

  it("la fiche ne contient ni la clé ni l'origine des propositions", () => {
    const { sheets } = prepare(candidates, JUDGES, "graine-1", NOW);
    const sheet = sheets[0];
    if (!sheet) throw new Error("fiche absente");
    const text = renderSheet(sheet);
    expect(text).toContain("Proposition A");
    expect(text).not.toMatch(/DERJA|ChatGPT/);
    expect(blankScoreRows(sheet)).toHaveLength(6);
  });

  it("refuse les propositions simulées, vides, en double ou qui trahissent leur origine", () => {
    const first = candidates[0] as Candidate;
    expect(validateCandidates(candidates)).toEqual([]);
    expect(validateCandidates([])).toHaveLength(1);
    expect(
      validateCandidates([{ ...first, derja: `${SIMULATED_MARKER} Ahla bik` }]).join(),
    ).toMatch(/générateur simulé/);
    expect(
      validateCandidates([{ ...first, chatgpt: "En tant qu'IA, je propose…" }]).join(),
    ).toMatch(/révèle son origine/);
    expect(validateCandidates([first, first]).join()).toMatch(/double/);
    expect(validateCandidates([{ ...first, chatgpt: "  " }]).join()).toMatch(/vide/);
  });
});

describe("test du signe", () => {
  it("calcule la queue binomiale exacte", () => {
    expect(binomialTail(18, 25)).toBeCloseTo(0.02164, 5);
    expect(binomialTail(17, 25)).toBeCloseTo(0.05388, 5);
    expect(binomialTail(0, 10)).toBe(1);
    expect(binomialTail(10, 10)).toBeCloseTo(1 / 1024, 10);
    expect(binomialTail(0, 0)).toBe(1);
  });
});

const scores = (value: number) =>
  Object.fromEntries(CRITERIA.map((c) => [c, value])) as ScoreRow["scores"]["A"];

/** Notes simulées : DERJA choisi pour les `wins` premiers jugements, ChatGPT ensuite. */
function rowsFor(wins: number, derjaScore = 5, chatgptScore = 3): ScoreRow[] {
  const { key } = prepare(candidates, JUDGES, "graine-1", NOW);
  return key.entries.map((entry, index) => {
    const other: Side = entry.derja === "A" ? "B" : "A";
    return {
      judge: entry.judge,
      productId: entry.productId,
      choice: index < wins ? entry.derja : other,
      scores: {
        [entry.derja]: scores(derjaScore),
        [other]: scores(chatgptScore),
      } as ScoreRow["scores"],
      errors: { A: 0, B: 0 },
    };
  });
}

describe("dépouillement", () => {
  const { key } = prepare(candidates, JUDGES, "graine-1", NOW);

  it("lève l'aveugle et atteint les seuils quand DERJA est nettement préféré", () => {
    const report = score(key, rowsFor(22));
    expect(report.overall).toEqual({ derja: 22, chatgpt: 3, ties: 0 });
    expect(report.preference).toBeCloseTo(0.88);
    expect(report.means.derja.naturel).toBe(5);
    expect(report.means.chatgpt.naturel).toBe(3);
    expect(report.passed).toBe(true);
    expect(renderReport(report)).toContain("SEUILS ATTEINTS");
  });

  it("n'atteint pas les seuils avec 17 sur 25 (p > 0,05)", () => {
    const report = score(key, rowsFor(17));
    expect(report.pValue).toBeGreaterThan(0.05);
    expect(report.passed).toBe(false);
  });

  it("exclut les « aucune » de la préférence et signale les notes manquantes ou en trop", () => {
    const rows = rowsFor(25).map((row, index) =>
      index < 5 ? { ...row, choice: "none" as const } : row,
    );
    const report = score(key, rows.slice(1));
    expect(report.overall.ties).toBe(4);
    expect(report.preference).toBe(1);
    expect(report.problems.join()).toMatch(/Note manquante/);
    expect(report.passed).toBe(false);

    const extra = score(key, [...rowsFor(25), { ...(rowsFor(25)[0] as ScoreRow) }]);
    expect(extra.problems.join()).toMatch(/double/);
  });

  it("ne valide pas si DERJA fait plus d'erreurs graves", () => {
    const rows = rowsFor(25).map((row) => {
      const entry = key.entries.find((e) => e.judge === row.judge && e.productId === row.productId);
      return {
        ...row,
        errors: { A: entry?.derja === "A" ? 1 : 0, B: entry?.derja === "B" ? 1 : 0 },
      };
    });
    const report = score(key, rows);
    expect(report.errors).toEqual({ derja: 25, chatgpt: 0 });
    expect(report.passed).toBe(false);
  });
});

describe("notes en CSV", () => {
  it("relit un CSV avec virgules, guillemets et retours à la ligne", () => {
    const text = formatCsv([
      ["juge", "commentaire"],
      ["J1", 'Bien, mais "trop" long\nà revoir'],
    ]);
    expect(parseCsv(text)).toEqual([
      ["juge", "commentaire"],
      ["J1", 'Bien, mais "trop" long\nà revoir'],
    ]);
  });

  it("valide les notes et signale chaque erreur avec sa ligne", () => {
    const header = [
      "juge",
      "produit",
      "choix",
      ...CRITERIA.map((c) => `A_${c}`),
      ...CRITERIA.map((c) => `B_${c}`),
      "A_erreurs",
      "B_erreurs",
      "commentaire",
    ];
    const good = ["J1", "P1", "a", "5", "4", "4", "5", "4", "3", "3", "2", "4", "3", "0", "1", ""];
    const bad = ["J1", "P2", "peut-être", ...Array.from({ length: 12 }, () => "3"), ""];
    const worse = ["J2", "P1", "B", "6", ...Array.from({ length: 11 }, () => "3"), ""];
    const { rows, problems } = parseScores(csvRecords(formatCsv([header, good, bad, worse])));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.choice).toBe("A");
    expect(rows[0]?.errors).toEqual({ A: 0, B: 1 });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/ligne 3.*choix/);
    expect(problems[1]).toMatch(/ligne 4.*A_naturel/);
  });
});

describe("proposition DERJA normalisée", () => {
  const URL = "https://www.boutique.example.tn/product/lampe-solaire";
  const HTML = `<script id="storefront-bootstrap" type="application/json">${JSON.stringify({
    data: {
      store: { currency: "TND" },
      products: [
        { name: "Lampe solaire", urlSlug: "lampe-solaire", salePrice: 29, shippingFee: 7 },
      ],
    },
  })}</script>`;

  async function mockPortfolio(): Promise<CreativePortfolio> {
    const ok = (r: ReturnType<typeof answerQuestion>): ProductBrief => {
      if (!r.ok) throw new Error(r.error);
      return r.brief;
    };
    let brief = startDiscovery(extractProduct(HTML, URL, NOW), NOW);
    brief = ok(answerQuestion(brief, "audience", "Familles avec jardin", NOW));
    brief = ok(allowRecommendations(ok(confirmBrief(skipRemainingQuestions(brief, NOW), NOW))));
    const result = await generatePortfolio({
      brief,
      language: {
        packId: "tn-derja",
        languageName: "Derja tunisienne",
        scripts: ["arabic", "latin", "arabizi"],
        registers: [],
        approvedTerms: [],
        taboos: [],
      },
      provider: createMockLlmProvider(),
      now: NOW,
    });
    if (!result.ok) throw new Error(result.error);
    return result.portfolio;
  }

  it("refuse un portefeuille simulé", async () => {
    const view = portfolioView(await mockPortfolio(), "free");
    expect(formatCandidate(view)).toEqual({ ok: false, error: expect.stringMatching(/simulé/) });
  });

  it("met au format normalisé le résultat offert : persona, angle, 3 hooks, mini-script", async () => {
    const portfolio = await mockPortfolio();
    const real = { ...portfolio, meta: { ...portfolio.meta, simulated: false } };
    const result = formatCandidate(portfolioView(real, "free"));
    if (!result.ok) throw new Error(result.error);
    expect(result.text).toMatch(/^PERSONA : /);
    expect(result.text).toContain("ANGLE : ");
    expect(result.text.match(/^\d\. /gm)).toHaveLength(3);
    expect(result.text).toMatch(/MINI-SCRIPT \(\d+ s\) :/);
  });
});
