/**
 * Premier filtre de conformité, déterministe, sur les textes français (titres, promesses, traductions).
 * Il ne remplace ni la validation humaine ni un avis juridique : il bloque les cas évidents
 * (santé, diagnostic, résultat garanti) et signale ceux qui demandent une preuve.
 * Les formulations interdites en Derja viendront du lexique relu par des natifs, pas de ce fichier.
 */

export type ComplianceRule =
  | "health_claim"
  | "diagnosis"
  | "guaranteed_result"
  | "absolute_claim"
  | "before_after"
  | "safety_claim";

export interface ComplianceIssue {
  readonly rule: ComplianceRule;
  /** `block` : jamais servi en l'état ; `warn` : preuve ou validation humaine nécessaire. */
  readonly severity: "block" | "warn";
  /** Extrait déclencheur, pour la relecture. */
  readonly match: string;
}

/** Motif délimité par des frontières Unicode (`\b` ignore les lettres accentuées et `%`). */
const words = (source: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "iu");

const RULES: readonly {
  readonly rule: ComplianceRule;
  readonly severity: ComplianceIssue["severity"];
  readonly pattern: RegExp;
}[] = [
  {
    rule: "health_claim",
    severity: "block",
    pattern: words(
      String.raw`gu[ée]ri[rts]?|gu[ée]rison|soigne[rs]?|traite(?:r|ment)?\s+(?:l[ae']|les|votre|vos|du|de\s+la)?\s*(?:maladie|acn[ée]|ecz[ée]ma|psoriasis|diab[èe]te|cancer|infection|chute\s+des\s+cheveux)|anti-?(?:cancer|diab[èe]te)|m[ée]dicament|th[ée]rapeutique`,
    ),
  },
  {
    rule: "diagnosis",
    severity: "block",
    pattern: words(String.raw`diagnosti(?:c|que|quer)|vous\s+souffrez\s+de`),
  },
  {
    rule: "guaranteed_result",
    severity: "block",
    pattern: words(
      String.raw`r[ée]sultats?\s+garantis?|garanti(?:e|s)?\s+(?:à\s+)?100\s*%|efficace\s+à\s+100\s*%|miracle|d[ée]finiti(?:f|ve)ment|pour\s+toujours|en\s+\d+\s+jours?\s+seulement`,
    ),
  },
  {
    rule: "absolute_claim",
    severity: "warn",
    pattern: words(
      String.raw`100\s*%|le\s+meilleur|la\s+meilleure|n[°ºo]\s*1|num[ée]ro\s+un|unique\s+au\s+monde`,
    ),
  },
  {
    rule: "before_after",
    severity: "warn",
    pattern: words(String.raw`avant\s*\/?\s*apr[èe]s`),
  },
  {
    rule: "safety_claim",
    severity: "warn",
    pattern: words(
      String.raw`sans\s+danger|sans\s+(?:aucun\s+)?effets?\s+secondaires?|100\s*%\s+naturel`,
    ),
  },
];

/** Problèmes trouvés dans un ensemble de textes, sans doublon par règle. */
export function findComplianceIssues(texts: readonly string[]): readonly ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  for (const { rule, severity, pattern } of RULES) {
    for (const text of texts) {
      const match = pattern.exec(text);
      if (match) {
        issues.push({ rule, severity, match: match[0].slice(0, 80) });
        break;
      }
    }
  }
  return issues;
}
