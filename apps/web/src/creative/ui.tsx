import { KNOWLEDGE_LABELS, type KnowledgeStatus } from "@jalgha/core";
import { useState, type ReactNode } from "react";

/** D'où vient une information : toujours visible à côté d'elle. */
export function StatusBadge({ status }: { readonly status: KnowledgeStatus }) {
  return <span className={`cs-badge is-${status}`}>{KNOWLEDGE_LABELS[status]}</span>;
}

/** Parole de l'assistant. `challenge` : il conteste au lieu d'approuver. */
export function AssistantNote(props: {
  readonly children: ReactNode;
  readonly tone?: "plain" | "challenge";
  readonly title?: string;
}) {
  const { children, tone = "plain", title } = props;
  return (
    <div className={`cs-note${tone === "challenge" ? " is-challenge" : ""}`}>
      <p className="cs-note-who">{title ?? "L'assistant"}</p>
      <div className="cs-note-body">{children}</div>
    </div>
  );
}

/** Choix unique parmi quelques options, en boutons. */
export function Choice<T extends string>(props: {
  readonly label: string;
  readonly value: T | null;
  readonly options: readonly { readonly id: T; readonly label: string; readonly hint?: string }[];
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
}) {
  const { label, value, options, onChange, disabled = false } = props;
  const hint = options.find((option) => option.id === value)?.hint;
  return (
    <div className="cs-choice" role="group" aria-label={label}>
      <span className="cs-choice-label">{label}</span>
      <div className="cs-chips">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="cs-chip"
            aria-pressed={value === option.id}
            disabled={disabled}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p className="cs-hint">{hint}</p>}
    </div>
  );
}

/** Bouton « Copier » : dit ce qui s'est passé, y compris quand le navigateur refuse. */
export function CopyButton({
  text,
  label = "Copier",
}: {
  readonly text: string;
  readonly label?: string;
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2500);
  }
  return (
    <button type="button" className="cs-btn cs-btn-quiet" onClick={() => void copy()}>
      {state === "done" ? "Copié" : state === "failed" ? "Copie impossible ici" : label}
    </button>
  );
}

/** Date courte, à la française : « 7 déc. ». */
export function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
