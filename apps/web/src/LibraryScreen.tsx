import {
  EXAMPLE_NOTICE,
  requirementLabel,
  type LibraryEntry,
  type LibraryExample,
  type LibraryKind,
  type LibraryReviewStatus,
} from "@jalgha/core";
import { useEffect, useState } from "react";
import { api } from "./api.js";

const KIND_TABS: readonly { readonly kind: LibraryKind; readonly label: string }[] = [
  { kind: "framework", label: "Formules" },
  { kind: "lever", label: "Leviers" },
  { kind: "tone", label: "Tons" },
  { kind: "awareness", label: "Niveaux de conscience" },
];

const REVIEW_LABELS: Readonly<Record<LibraryReviewStatus, string>> = {
  draft: "Brouillon",
  validated: "Validée",
  rejected: "Rejetée",
};

const RISK_LABELS = { low: "Risque faible", medium: "Risque moyen", high: "Risque élevé" } as const;

function List({ title, items }: { readonly title: string; readonly items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </>
  );
}

function ExampleBlock({ example }: { readonly example: LibraryExample }) {
  return (
    <section className="library-example" aria-label="Exemple">
      <h4>Exemple</h4>
      <p className="muted">Brief fictif : {example.brief}</p>
      <dl>
        {example.lines.map((line) => (
          <div key={`${line.label}:${line.text}`}>
            <dt>{line.label}</dt>
            <dd>{line.text}</dd>
          </div>
        ))}
      </dl>
      {example.dont && (
        <div className="library-dont">
          <p>
            <strong>À ne pas faire :</strong> {example.dont.text}
          </p>
          <p>Pourquoi : {example.dont.why}</p>
        </div>
      )}
    </section>
  );
}

function EntryCard({
  entry,
  labels,
}: {
  readonly entry: LibraryEntry;
  readonly labels: ReadonlyMap<string, string>;
}) {
  return (
    <article className="card library-entry">
      <header className="library-head">
        <h3>{entry.label}</h3>
        <span className={`badge badge-library-${entry.review.status}`}>
          {REVIEW_LABELS[entry.review.status]}
        </span>
        {entry.kind === "lever" && (
          <span className={`badge badge-risk-${entry.risk}`}>{RISK_LABELS[entry.risk]}</span>
        )}
      </header>
      <p className="library-explanation">
        <strong>En clair :</strong> {entry.explanation}
      </p>
      <p className="muted">{entry.summary}</p>
      {entry.kind === "framework" && (
        <ol className="steps">
          {entry.steps.map((step) => (
            <li key={step.key}>
              <strong>{step.label}</strong> : {step.purpose}
            </li>
          ))}
        </ol>
      )}
      {entry.kind === "tone" && (
        <>
          <List title="À faire" items={entry.do} />
          <List title="À éviter" items={entry.dont} />
        </>
      )}
      {entry.kind === "awareness" && (
        <p>
          Formules adaptées :{" "}
          {entry.suggestedFrameworks.map((id) => labels.get(id) ?? id).join(", ")}
        </p>
      )}
      <ExampleBlock example={entry.example} />
      <List title="Quand l'utiliser" items={entry.whenToUse} />
      <List title="Quand l'éviter" items={entry.avoidWhen} />
      <List
        title="Exige"
        items={
          entry.requires.length > 0 ? entry.requires.map(requirementLabel) : ["Rien de particulier"]
        }
      />
      <List title="Garde-fous" items={entry.guardrails} />
      <p className="muted">
        {entry.origin
          ? `Origine du concept : ${entry.origin.author}, ${entry.origin.work} (${entry.origin.year}). `
          : "Origine du concept incertaine : non citée. "}
        Rédaction : {entry.draftedBy}, {entry.draftedAt}.
      </p>
    </article>
  );
}

/** Relecture de la bibliothèque créative (administrateurs et relecteurs). Lecture seule. */
export function LibraryScreen() {
  const [entries, setEntries] = useState<readonly LibraryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<LibraryKind>("framework");

  useEffect(() => {
    let cancelled = false;
    void api.library().then((result) => {
      if (cancelled) return;
      if (result.ok) setEntries(result.data.entries);
      else setError(result.message);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!entries) return <p className="muted">Chargement…</p>;

  const labels = new Map(entries.map((entry) => [entry.id, entry.label]));
  const shown = entries.filter((entry) => entry.kind === kind);
  const drafts = entries.filter((entry) => entry.review.status === "draft").length;

  return (
    <section>
      <h2>Bibliothèque créative</h2>
      <p className="notice">
        {drafts} entrée{drafts > 1 ? "s" : ""} en brouillon. Rien n&apos;est utilisé par la
        génération, le chat de découverte ni le MCP avant validation.
      </p>
      <p className="muted">{EXAMPLE_NOTICE}</p>
      <div className="tabs" role="tablist" aria-label="Catégories">
        {KIND_TABS.map((tab) => (
          <button
            key={tab.kind}
            type="button"
            role="tab"
            aria-selected={kind === tab.kind}
            className={kind === tab.kind ? "" : "secondary"}
            onClick={() => setKind(tab.kind)}
          >
            {tab.label} ({entries.filter((entry) => entry.kind === tab.kind).length})
          </button>
        ))}
      </div>
      {shown.map((entry) => (
        <EntryCard key={entry.id} entry={entry} labels={labels} />
      ))}
    </section>
  );
}
