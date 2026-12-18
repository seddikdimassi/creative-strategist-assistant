import {
  LEXICON_LIMITS,
  type LexiconDraft,
  type LexiconEntry,
  type LexiconOrigin,
  type LexiconSector,
  type LexiconStatus,
} from "@jalgha/language-packs";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type LexiconEvent, type LexiconListing } from "./api.js";
import { formatDate } from "./ExtractionView.js";

const STATUS_TABS: readonly { readonly status: LexiconStatus; readonly label: string }[] = [
  { status: "proposed", label: "À relire" },
  { status: "validated", label: "Validées" },
  { status: "rejected", label: "Rejetées" },
];

const STATUS_LABELS: Readonly<Record<LexiconStatus, string>> = {
  proposed: "Proposée",
  validated: "Validée",
  rejected: "Rejetée",
};

const SCRIPT_LABELS: Readonly<Record<LexiconEntry["script"], string>> = {
  arabic: "Écriture arabe",
  latin: "Écriture latine",
  arabizi: "Arabizi (chiffres et lettres latines)",
};

const SECTOR_LABELS: Readonly<Record<LexiconSector, string>> = {
  general: "Général",
  cosmetics: "Cosmétique",
  supplements: "Compléments alimentaires",
};

const ORIGIN_LABELS: Readonly<Record<LexiconOrigin, string>> = {
  native_contribution: "Apport d'un relecteur natif",
  public_observation: "Vue dans une publicité ou une page publique",
  licensed_source: "Source sous licence (servable aux clients)",
};

const ACTION_LABELS: Readonly<Record<LexiconEvent["action"], string>> = {
  propose: "Proposée",
  edit: "Modifiée (retour en relecture)",
  validate: "Validée",
  reject: "Rejetée",
};

const EMPTY_DRAFT: LexiconDraft = {
  term: "",
  script: "arabizi",
  meaningFr: "",
  register: null,
  regions: [],
  sector: "general",
  example: null,
  origin: "native_contribution",
  sourceId: null,
  evidenceUrl: null,
};

const draftOf = (entry: LexiconEntry): LexiconDraft => ({
  term: entry.term,
  script: entry.script,
  meaningFr: entry.meaningFr,
  register: entry.register,
  regions: entry.regions,
  sector: entry.sector,
  example: entry.example,
  origin: entry.origin,
  sourceId: entry.sourceId,
  evidenceUrl: entry.evidenceUrl,
});

type Options = LexiconListing["options"];

function EntryForm(props: {
  readonly options: Options;
  readonly initial: LexiconDraft;
  readonly submitLabel: string;
  readonly onSubmit: (draft: LexiconDraft) => Promise<string | null>;
  readonly onCancel: () => void;
}) {
  const { options, onSubmit, onCancel } = props;
  const [draft, setDraft] = useState<LexiconDraft>(props.initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof LexiconDraft>(key: K, value: LexiconDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(await onSubmit(draft));
    setBusy(false);
  }

  const toggleRegion = (region: string) =>
    set(
      "regions",
      draft.regions.includes(region)
        ? draft.regions.filter((r) => r !== region)
        : [...draft.regions, region],
    );

  return (
    <form className="card stack lexicon-form" onSubmit={(event) => void submit(event)}>
      <label className="field-col">
        <span>Expression</span>
        <input
          dir="auto"
          value={draft.term}
          maxLength={LEXICON_LIMITS.term}
          onChange={(event) => set("term", event.target.value)}
          required
        />
      </label>
      <label className="field-col">
        <span>Écriture</span>
        <select
          value={draft.script}
          onChange={(event) => set("script", event.target.value as LexiconDraft["script"])}
        >
          {options.scripts.map((script) => (
            <option key={script} value={script}>
              {SCRIPT_LABELS[script]}
            </option>
          ))}
        </select>
      </label>
      <label className="field-col">
        <span>Sens en français</span>
        <input
          value={draft.meaningFr}
          maxLength={LEXICON_LIMITS.meaningFr}
          onChange={(event) => set("meaningFr", event.target.value)}
          required
        />
      </label>
      <label className="field-col">
        <span>Registre (facultatif)</span>
        <input
          list="lexicon-registers"
          value={draft.register ?? ""}
          maxLength={LEXICON_LIMITS.register}
          onChange={(event) => set("register", event.target.value)}
        />
        <datalist id="lexicon-registers">
          {options.registers.map((register) => (
            <option key={register} value={register} />
          ))}
        </datalist>
      </label>
      <label className="field-col">
        <span>Secteur</span>
        <select
          value={draft.sector}
          onChange={(event) => set("sector", event.target.value as LexiconSector)}
        >
          {options.sectors.map((sector) => (
            <option key={sector} value={sector}>
              {SECTOR_LABELS[sector]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="regions">
        <legend>
          Régions où l'expression est employée{" "}
          <span className="muted">(aucune cochée = toute la Tunisie)</span>
        </legend>
        {options.regions.map((region) => (
          <label key={region} className="check">
            <input
              type="checkbox"
              checked={draft.regions.includes(region)}
              onChange={() => toggleRegion(region)}
            />{" "}
            {region}
          </label>
        ))}
      </fieldset>
      <label className="field-col">
        <span>Exemple d'emploi (facultatif)</span>
        <textarea
          dir="auto"
          rows={2}
          value={draft.example ?? ""}
          maxLength={LEXICON_LIMITS.example}
          onChange={(event) => set("example", event.target.value)}
        />
      </label>
      <fieldset>
        <legend>Provenance</legend>
        {(Object.keys(ORIGIN_LABELS) as LexiconOrigin[]).map((origin) => (
          <label key={origin} className="check block">
            <input
              type="radio"
              name="origin"
              checked={draft.origin === origin}
              onChange={() => set("origin", origin)}
            />{" "}
            {ORIGIN_LABELS[origin]}
          </label>
        ))}
        {draft.origin === "licensed_source" &&
          (options.sources.length === 0 ? (
            <p className="hint">
              Aucune source sous licence ne peut alimenter le lexique client pour l'instant.
            </p>
          ) : (
            <select
              aria-label="Source sous licence"
              value={draft.sourceId ?? ""}
              onChange={(event) => set("sourceId", event.target.value || null)}
              required
            >
              <option value="">Choisir…</option>
              {options.sources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.title}
                </option>
              ))}
            </select>
          ))}
        {draft.origin === "public_observation" && (
          <input
            type="url"
            aria-label="Adresse où l'expression a été vue"
            placeholder="https://…"
            value={draft.evidenceUrl ?? ""}
            onChange={(event) => set("evidenceUrl", event.target.value)}
            required
          />
        )}
      </fieldset>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? "Enregistrement…" : props.submitLabel}
        </button>
        <button type="button" className="link" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}

function History({ entryId }: { readonly entryId: string }) {
  const [data, setData] = useState<{
    events: LexiconEvent[];
    people: Record<string, string>;
  } | null>(null);
  useEffect(() => {
    void api.lexiconHistory(entryId).then((result) => {
      if (result.ok) setData(result.data);
    });
  }, [entryId]);
  if (!data) return <p className="muted hint">Chargement…</p>;
  return (
    <ol className="history">
      {data.events.map((event) => (
        <li key={event.version}>
          {ACTION_LABELS[event.action]} par {data.people[event.actorUserId] ?? "un relecteur"} le{" "}
          {formatDate(event.createdAt)}
          {event.note ? ` : « ${event.note} »` : ""}
        </li>
      ))}
    </ol>
  );
}

function EntryCard(props: {
  readonly entry: LexiconEntry;
  readonly people: Readonly<Record<string, string>>;
  readonly options: Options;
  readonly userId: string;
  readonly onChanged: () => void;
}) {
  const { entry, people, options, userId, onChanged } = props;
  const [mode, setMode] = useState<"view" | "edit" | "reject" | "history">("view");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ownProposal = entry.proposedBy === userId;
  const sourceTitle = options.sources.find((s) => s.id === entry.sourceId)?.title ?? entry.sourceId;

  async function review(action: "validate" | "reject") {
    setBusy(true);
    setError(null);
    const result = await api.reviewLexicon(
      entry.id,
      entry.version,
      action,
      action === "reject" ? note : null,
    );
    setBusy(false);
    if (result.ok) onChanged();
    else setError(result.message);
  }

  if (mode === "edit") {
    return (
      <EntryForm
        options={options}
        initial={draftOf(entry)}
        submitLabel="Enregistrer (retour en relecture)"
        onCancel={() => setMode("view")}
        onSubmit={async (draft) => {
          const result = await api.editLexicon(entry.id, entry.version, draft);
          if (!result.ok) return result.message;
          onChanged();
          return null;
        }}
      />
    );
  }

  return (
    <li className="card lexicon-entry">
      <div className="brief-head">
        <p className="lexicon-term" dir="auto">
          {entry.term}
        </p>
        <span className={`badge badge-lexicon-${entry.status}`}>{STATUS_LABELS[entry.status]}</span>
      </div>
      <p>{entry.meaningFr}</p>
      {entry.example && (
        <p className="muted" dir="auto">
          « {entry.example} »
        </p>
      )}
      <p className="muted hint">
        {SCRIPT_LABELS[entry.script]} · {SECTOR_LABELS[entry.sector]}
        {entry.register ? ` · registre ${entry.register}` : ""} ·{" "}
        {entry.regions.length === 0 ? "toute la Tunisie" : entry.regions.join(", ")}
      </p>
      <p className="muted hint">
        {ORIGIN_LABELS[entry.origin]}
        {entry.origin === "licensed_source" && sourceTitle ? ` : ${sourceTitle}` : ""}
        {entry.origin === "public_observation" && entry.evidenceUrl && (
          <>
            {" : "}
            <a href={entry.evidenceUrl} target="_blank" rel="noopener noreferrer nofollow">
              voir
            </a>
          </>
        )}
      </p>
      <p className="muted hint">
        Proposée par {people[entry.proposedBy] ?? "un relecteur"} le {formatDate(entry.createdAt)}
        {entry.reviewedBy &&
          ` · ${entry.status === "validated" ? "validée" : "rejetée"} par ${people[entry.reviewedBy] ?? "un relecteur"}`}
        {entry.reviewNote ? ` : « ${entry.reviewNote} »` : ""}
      </p>

      {mode === "reject" && (
        <div className="stack">
          <label className="field-col">
            <span>Motif du rejet (obligatoire)</span>
            <input
              value={note}
              maxLength={LEXICON_LIMITS.note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="secondary danger"
              disabled={busy || note.trim() === ""}
              onClick={() => void review("reject")}
            >
              Confirmer le rejet
            </button>
            <button type="button" className="link" onClick={() => setMode("view")}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {mode !== "reject" && (
        <div className="actions">
          {entry.status === "proposed" && (
            <button
              type="button"
              disabled={busy || ownProposal}
              title={ownProposal ? "Une autre personne doit valider votre proposition." : undefined}
              onClick={() => void review("validate")}
            >
              Valider
            </button>
          )}
          {entry.status !== "rejected" && (
            <button type="button" className="secondary" onClick={() => setMode("reject")}>
              {entry.status === "validated" ? "Retirer" : "Rejeter"}
            </button>
          )}
          <button type="button" className="link" onClick={() => setMode("edit")}>
            {entry.status === "rejected" ? "Corriger et reproposer" : "Modifier"}
          </button>
          <button
            type="button"
            className="link"
            aria-expanded={mode === "history"}
            onClick={() => setMode(mode === "history" ? "view" : "history")}
          >
            Historique
          </button>
          {ownProposal && entry.status === "proposed" && (
            <span className="muted hint">Votre proposition : un autre relecteur doit valider.</span>
          )}
        </div>
      )}
      {mode === "history" && <History entryId={entry.id} />}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/**
 * Relecture native du lexique propriétaire : proposer, valider, rejeter, avec registre et région.
 * Seules les expressions validées sont utilisées pour générer les briefs.
 */
export function LexiconScreen({ userId }: { readonly userId: string }) {
  const [status, setStatus] = useState<LexiconStatus>("proposed");
  const [query, setQuery] = useState("");
  const [listing, setListing] = useState<LexiconListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const result = await api.lexicon({ status, ...(query.trim() ? { q: query.trim() } : {}) });
    if (result.ok) {
      setListing(result.data);
      setError(null);
    } else {
      setError(result.message);
    }
  }, [status, query]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="lexicon-title">
      <h1 id="lexicon-title">Lexique Derja</h1>
      <p className="muted">
        Lexique propriétaire relu par des locuteurs natifs. Seules les expressions validées servent
        à générer les briefs. On ne valide jamais sa propre proposition ; toute modification renvoie
        l'expression en relecture. Les ressources LINAGORA ne l'alimentent pas (évaluation interne
        seulement).
      </p>

      {!adding && (
        <div className="actions toolbar">
          <button type="button" onClick={() => setAdding(true)} disabled={listing === null}>
            Proposer une expression
          </button>
        </div>
      )}
      {adding && listing && (
        <EntryForm
          options={listing.options}
          initial={EMPTY_DRAFT}
          submitLabel="Proposer"
          onCancel={() => setAdding(false)}
          onSubmit={async (draft) => {
            const result = await api.proposeLexicon(draft);
            if (!result.ok) return result.message;
            setAdding(false);
            setStatus("proposed");
            await load();
            return null;
          }}
        />
      )}

      <div className="tabs" role="tablist" aria-label="Statut des expressions">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.status}
            type="button"
            role="tab"
            aria-selected={status === tab.status}
            className={status === tab.status ? "tab active" : "tab"}
            onClick={() => setStatus(tab.status)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="sr-only">Rechercher</span>
        <input
          type="search"
          dir="auto"
          placeholder="Rechercher une expression ou un sens"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {listing === null && error === null && <p className="muted">Chargement…</p>}
      {listing && listing.entries.length === 0 && (
        <p className="muted">Aucune expression dans cette liste.</p>
      )}
      {listing && listing.entries.length > 0 && (
        <ul className="lexicon-list">
          {listing.entries.map((entry) => (
            <EntryCard
              key={`${entry.id}:${entry.version}`}
              entry={entry}
              people={listing.people}
              options={listing.options}
              userId={userId}
              onChanged={() => void load()}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
