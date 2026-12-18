import {
  BRIEF_QUESTIONS,
  briefChoices,
  canGenerate,
  canRecommend,
  composeAnswer,
  isKeyTopic,
  keyFieldProgress,
  MAX_ANSWER_LENGTH,
  type BriefEntry,
  type BriefTopic,
  type ChoiceGroup,
  type MarketPack,
  type ProductBrief,
} from "@jalgha/core";
import { useState, type FormEvent } from "react";
import { api } from "./api.js";

const ORIGIN_LABELS: Readonly<Record<BriefEntry["origin"], string>> = {
  page: "Confirmé par la page",
  client: "Confirmé par vous",
  unknown: "Inconnu",
};

/** « Cible, Interdits » : les champs clés qu'il reste à renseigner. */
export function missingKeyLabels(brief: ProductBrief): string {
  return keyFieldProgress(brief)
    .missing.map((topic) => BRIEF_QUESTIONS[topic].label)
    .join(", ");
}

/**
 * Étape « Brief » : cinq champs clés à renseigner, les autres repliés sous « Affiner ».
 * Un seul chemin de saisie : « Répondre » ou « Corriger » ouvre la question du champ, sur place.
 * Chaque réponse est enregistrée sur le serveur comme une nouvelle version, sans étape de confirmation :
 * c'est « Générer » qui vaut confirmation. L'écran ne calcule rien, il affiche le brief renvoyé par l'API.
 */
export function Discovery(props: {
  readonly productId: string;
  readonly brief: ProductBrief;
  readonly onBrief: (brief: ProductBrief) => void;
  readonly market: Pick<MarketPack, "audienceRegions">;
  /** Des briefs créatifs existent déjà : on y retourne, la régénération se décide là-bas. */
  readonly hasPortfolio: boolean;
  /** Lance la première génération ; renvoie un message d'erreur, ou `null` si tout s'est bien passé. */
  readonly onGenerate: () => Promise<string | null>;
  readonly onShowCreative: () => void;
}) {
  const { productId, brief, onBrief, market, hasPortfolio, onGenerate, onShowCreative } = props;
  // Une question prioritaire à la fois : le premier champ clé inconnu est ouvert d'office.
  const [editing, setEditing] = useState<BriefTopic | null>(
    () => keyFieldProgress(brief).missing[0] ?? null,
  );
  const [draft, setDraft] = useState("");
  const [chosen, setChosen] = useState<readonly (readonly string[])[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);

  const progress = keyFieldProgress(brief);
  const ready = canGenerate(brief);
  const keyEntries = brief.entries.filter((entry) => isKeyTopic(entry.topic));
  const otherEntries = brief.entries.filter((entry) => !isKeyTopic(entry.topic));
  const otherKnown = otherEntries.filter((entry) => entry.origin !== "unknown").length;

  function open(topic: BriefTopic | null, value: string) {
    setEditing(topic);
    setDraft(value);
    setChosen([]);
  }

  function toggle(groupIndex: number, group: ChoiceGroup, option: string) {
    setChosen((current) => {
      const next = [...current];
      const picked = next[groupIndex] ?? [];
      next[groupIndex] = picked.includes(option)
        ? picked.filter((other) => other !== option)
        : group.multiple
          ? [...picked, option]
          : [option];
      return next;
    });
  }

  async function onSave(event: FormEvent<HTMLFormElement>, groups: readonly ChoiceGroup[]) {
    event.preventDefault();
    if (!editing || busy) return;
    const answer = composeAnswer(
      groups.map((_, index) => chosen[index] ?? []),
      draft,
    );
    if (answer === "") {
      setError(groups.length > 0 ? "Cochez ou écrivez une réponse." : "Écrivez une réponse.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.briefAction(productId, brief.version, {
      action: "answer",
      topic: editing,
      answer,
    });
    setBusy(false);
    if (result.ok) {
      onBrief(result.data.brief);
      // Après un champ clé, la question du champ clé suivant s'ouvre toute seule.
      open(
        isKeyTopic(editing) ? (keyFieldProgress(result.data.brief).missing[0] ?? null) : null,
        "",
      );
      return;
    }
    // Conflit de version : le serveur renvoie le brief à jour, on l'affiche.
    const latest = result.body["brief"];
    if (result.code === "version_conflict" && typeof latest === "object" && latest !== null) {
      onBrief(latest as ProductBrief);
    }
    setError(result.message);
  }

  async function generate() {
    if (generating) return;
    setGenerating(true);
    setError(null);
    const message = await onGenerate();
    setGenerating(false);
    if (message !== null) setError(message);
  }

  const field = (entry: BriefEntry) => {
    const { label, question, hint } = BRIEF_QUESTIONS[entry.topic];
    const groups = briefChoices(entry.topic, market);
    return (
      <li key={entry.topic}>
        <div className="brief-head">
          <strong>{label}</strong>
          <span className={`badge badge-origin-${entry.origin}`}>
            {ORIGIN_LABELS[entry.origin]}
          </span>
          {editing !== entry.topic && (
            <button
              type="button"
              className="link"
              onClick={() => {
                open(entry.topic, entry.answer.value ?? "");
                setError(null);
              }}
              disabled={busy}
            >
              {entry.origin === "unknown" ? "Répondre" : "Corriger"}
            </button>
          )}
        </div>
        {editing === entry.topic ? (
          <form className="chat" onSubmit={(event) => void onSave(event, groups)}>
            <label htmlFor={`answer-${entry.topic}`}>{question}</label>
            <p className="muted hint">{hint}</p>
            {groups.map((group, groupIndex) => (
              <div key={group.label} className="chips" role="group" aria-label={group.label}>
                <span className="muted chips-label">{group.label}</span>
                {group.options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className="chip"
                    aria-pressed={(chosen[groupIndex] ?? []).includes(option)}
                    onClick={() => toggle(groupIndex, group, option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            ))}
            <textarea
              id={`answer-${entry.topic}`}
              dir="auto"
              rows={2}
              maxLength={MAX_ANSWER_LENGTH}
              placeholder={groups.length > 0 ? "Précision (facultatif)" : undefined}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className="actions">
              <button type="submit" disabled={busy}>
                Enregistrer
              </button>
              <button type="button" className="secondary" onClick={() => open(null, "")}>
                Annuler
              </button>
            </div>
          </form>
        ) : (
          entry.answer.value !== null && <p dir="auto">{entry.answer.value}</p>
        )}
      </li>
    );
  };

  return (
    <div className="card">
      <h2>Brief produit</h2>
      <p className="muted" role="status">
        Champs clés renseignés : {progress.done}/{progress.total}
      </p>
      <ul className="brief">{keyEntries.map(field)}</ul>

      <details className="refine">
        <summary>
          Affiner (facultatif) · {otherKnown} renseigné{otherKnown > 1 ? "s" : ""} sur{" "}
          {otherEntries.length}
        </summary>
        <ul className="brief">{otherEntries.map(field)}</ul>
      </details>

      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="actions">
        {hasPortfolio ? (
          <button type="button" onClick={onShowCreative}>
            Voir les briefs créatifs →
          </button>
        ) : (
          <button type="button" onClick={() => void generate()} disabled={!ready || generating}>
            {generating ? "Génération…" : "Générer les briefs créatifs (gratuit)"}
          </button>
        )}
        {!ready && !hasPortfolio && (
          <span className="muted hint">Encore à renseigner : {missingKeyLabels(brief)}.</span>
        )}
        {ready && !hasPortfolio && !canRecommend(brief) && (
          <span className="muted hint">En générant, vous confirmez ce brief tel qu'il est.</span>
        )}
      </div>
    </div>
  );
}
