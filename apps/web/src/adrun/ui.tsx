import { useState, type ReactNode } from "react";
import { useT } from "./i18n.js";

/** Petits composants du parcours v2 : pastilles, avis, icônes, bouton « Copier ». */

export type Tone = "accent" | "ok" | "warn" | "danger" | "info" | "mute" | "outline";

export function Badge(props: { readonly tone: Tone; readonly children: ReactNode }) {
  return <span className={`ad-badge is-${props.tone}`}>{props.children}</span>;
}

export function Kicker({ children }: { readonly children: ReactNode }) {
  return <p className="ad-kicker">{children}</p>;
}

/** « Mon avis » : l'assistant dit ce qu'il pense, en une phrase. */
export function Opinion({ children }: { readonly children: ReactNode }) {
  const t = useT();
  return (
    <p className="ad-opinion">
      <strong>{t("opinion")}</strong> {children}
    </p>
  );
}

const svg = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export const Icon = {
  back: (
    <svg {...svg} width="22" height="22" viewBox="0 0 24 24" strokeWidth="2">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  ),
  doc: (
    <svg {...svg} width="16" height="16" viewBox="0 0 24 24" strokeWidth="2">
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </svg>
  ),
  plus: (
    <svg {...svg} width="20" height="20" viewBox="0 0 24 24" strokeWidth="2.2">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  pen: (
    <svg {...svg} width="18" height="18" viewBox="0 0 24 24" strokeWidth="2">
      <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
    </svg>
  ),
  lock: (
    <svg {...svg} width="14" height="14" viewBox="0 0 24 24" strokeWidth="2.2">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </svg>
  ),
  check: (
    <svg {...svg} width="14" height="14" viewBox="0 0 24 24" strokeWidth="3">
      <path d="M5 12l5 5 9-10" />
    </svg>
  ),
  again: (
    <svg {...svg} width="16" height="16" viewBox="0 0 24 24" strokeWidth="2">
      <path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7" />
    </svg>
  ),
  bottle: (
    <svg width="26" height="40" viewBox="0 0 26 40" aria-hidden="true">
      <rect x="9" y="1" width="8" height="7" rx="2" fill="#1A1A17" />
      <rect x="3" y="8" width="20" height="31" rx="5" fill="#3BA9C9" />
      <rect x="7" y="18" width="12" height="10" rx="2" fill="#FFFFFF" />
    </svg>
  ),
};

/** Copie un texte. Le bouton le confirme ; si le navigateur refuse, il ne prétend rien. */
export function CopyButton(props: {
  readonly text: string;
  readonly label?: string;
  readonly className?: string;
}) {
  const t = useT();
  const [done, setDone] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(props.text);
      setDone(true);
    } catch {
      setDone(false);
    }
  }

  return (
    <button
      type="button"
      className={props.className ?? "ad-pill"}
      aria-pressed={done}
      onClick={() => void copy()}
    >
      {done ? t("copied") : (props.label ?? t("copy"))}
    </button>
  );
}

/** Date courte : « 7 déc. ». */
export function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
