import {
  EMPTY_RESULT,
  KNOWLEDGE_LABELS,
  RESULT_FIELDS,
  ROLE_LABELS,
  ROLE_NOTES,
  SIGNAL_LABELS,
  SIGNAL_NOTES,
  TIER_LABELS,
  TN_MARKET,
  buildLaunchBriefs,
  formatCount,
  formatUsd,
  launchBriefText,
  planPortfolio,
  readLearningRound,
} from "@jalgha/core";
import { useState } from "react";
import { AssistantNote, CopyButton } from "../ui.js";
import { BudgetChoiceField } from "./early.js";
import type { StepProps } from "./types.js";

/** Un seul marché actif pendant le test : la Tunisie. */
const ADS = TN_MARKET.ads;

/** Budget & Portfolio : combien de créas tester, et le rôle de chacune. Jamais de gagnant annoncé. */
export function BudgetStep({ run, dispatch }: StepProps) {
  const plan = planPortfolio(run, ADS);
  if (!plan) return <p className="cs-muted">Choisis d'abord un angle dans la Creative Battle.</p>;
  const source = plan.sources[0]?.ref;

  return (
    <>
      <div className="cs-card cs-stack">
        <BudgetChoiceField
          value={run.mission?.budget}
          onChange={(budget) => dispatch({ type: "set_budget", budget })}
        />
      </div>

      <section className="cs-card cs-stack" aria-labelledby="cs-tier-title">
        <h2 id="cs-tier-title">
          {TIER_LABELS[plan.tier]}{" "}
          <span className="cs-badge is-hypothesis">{KNOWLEDGE_LABELS[plan.status]}</span>
        </h2>
        {plan.split && (
          <div className="cs-split" aria-label="Répartition du budget">
            <span style={{ flexGrow: plan.split.exploit }} className="is-exploit">
              Exploiter {plan.split.exploit} %
            </span>
            <span style={{ flexGrow: plan.split.iterate }} className="is-iterate">
              Itérer {plan.split.iterate} %
            </span>
            <span style={{ flexGrow: plan.split.explore }} className="is-explore">
              Explorer {plan.split.explore} %
            </span>
          </div>
        )}
        <ul className="cs-list">
          {plan.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        {source && <p className="cs-hint">Source : {source}.</p>}
      </section>

      <h2 className="cs-section-title">Ton portfolio de créas</h2>
      <ol className="cs-options">
        {plan.rows.map((row) => (
          <li key={row.id} className="cs-option">
            <span className="cs-option-head">
              <strong>
                Créa {row.priority} · {row.angleName}
              </strong>
              <span className={`cs-tag is-role-${row.role}`} title={ROLE_NOTES[row.role]}>
                {ROLE_LABELS[row.role]}
              </span>
            </span>
            <blockquote className="cs-hook" dir="auto">
              {row.hook}
            </blockquote>
            <dl className="cs-facts">
              <div>
                <dt>Rôle</dt>
                <dd>{ROLE_NOTES[row.role]}</dd>
              </div>
              <div>
                <dt>Hypothèse</dt>
                <dd>{row.hypothesis}</dd>
              </div>
              <div>
                <dt>Format</dt>
                <dd>{row.format}</dd>
              </div>
              <div>
                <dt>Coût</dt>
                <dd>{row.costUsd === null ? "À fixer" : formatUsd(row.costUsd)}</dd>
              </div>
              <div>
                <dt>Signal attendu</dt>
                <dd>{row.signal}</dd>
              </div>
              <div>
                <dt>Décision selon le résultat</dt>
                <dd>{row.decision}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ol>
    </>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Launch Brief : une fiche par créa, à copier, télécharger ou envoyer. */
export function LaunchStep({ run }: StepProps) {
  const briefs = buildLaunchBriefs(run, ADS);
  const [current, setCurrent] = useState(0);
  const brief = briefs[current] ?? briefs[0];
  if (!brief) return <p className="cs-muted">Choisis d'abord un angle dans la Creative Battle.</p>;
  const text = launchBriefText(run, brief);
  const mail = `mailto:?subject=${encodeURIComponent(`Launch Brief · ${brief.title}`)}&body=${encodeURIComponent(text)}`;

  return (
    <>
      <div className="cs-chips" role="tablist" aria-label="Créas">
        {briefs.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className="cs-chip"
            aria-selected={item.id === brief.id}
            aria-pressed={item.id === brief.id}
            onClick={() => setCurrent(index)}
          >
            Créa {index + 1}
          </button>
        ))}
      </div>

      <article className="cs-card cs-brief">
        <p className="cs-eyebrow">Launch Brief</p>
        <h2>{brief.title}</h2>
        <dl className="cs-lines">
          {brief.fields.map((field) => (
            <div key={field.label}>
              <dt>{field.label}</dt>
              <dd dir="auto">{field.text}</dd>
            </div>
          ))}
        </dl>
        <div className="cs-actions">
          <CopyButton text={text} label="Copier la fiche" />
          <button
            type="button"
            className="cs-btn cs-btn-quiet"
            onClick={() => download(`launch-brief-${brief.id}.md`, text)}
          >
            Télécharger
          </button>
          <a className="cs-btn cs-btn-quiet" href={mail}>
            Envoyer par e-mail
          </a>
        </div>
      </article>
    </>
  );
}

/** Learning Round : résultats saisis à la main, lus sans conclure trop vite. */
export function LearningStep({ run, dispatch }: StepProps) {
  const plan = planPortfolio(run, ADS);
  if (!plan) return <p className="cs-muted">Choisis d'abord un angle dans la Creative Battle.</p>;
  const round = readLearningRound(
    plan.rows.map((row) => row.id),
    run.results,
    ADS,
  );

  return (
    <>
      <AssistantNote>
        <p>
          Quand tes créas ont tourné, saisis ici ce que tu lis dans ton gestionnaire de publicités.
          Rien n'est connecté : je lis seulement ce que tu écris, et je ne désigne pas de gagnant.
        </p>
      </AssistantNote>

      <ol className="cs-options">
        {plan.rows.map((row) => {
          const result = run.results[row.id] ?? EMPTY_RESULT;
          const reading = round.readings.find((item) => item.id === row.id);
          return (
            <li key={row.id} className="cs-option">
              <span className="cs-option-head">
                <strong>
                  Créa {row.priority} · {row.angleName}
                </strong>
                {reading && (
                  <span
                    className={`cs-tag is-signal-${reading.signal}`}
                    title={SIGNAL_NOTES[reading.signal]}
                  >
                    {SIGNAL_LABELS[reading.signal]}
                  </span>
                )}
                {round.leadingId === row.id && <span className="cs-tag">En tête sur ce test</span>}
              </span>
              <div className="cs-results">
                {RESULT_FIELDS.map((field) => (
                  <div key={field.key} className="cs-result-field">
                    <label htmlFor={`cs-${row.id}-${field.key}`} title={field.hint}>
                      {field.label}
                    </label>
                    <input
                      id={`cs-${row.id}-${field.key}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={result[field.key] ?? ""}
                      onChange={(event) =>
                        dispatch({
                          type: "set_result",
                          id: row.id,
                          key: field.key,
                          value: event.target.value === "" ? null : Number(event.target.value),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              {reading && <p className="cs-reading">{reading.text}</p>}
            </li>
          );
        })}
      </ol>

      <section className="cs-card cs-stack">
        <h2>Ce que je lis</h2>
        <p>{round.summary}</p>
        <p className="cs-hint">
          Seuil de lecture : environ {formatCount(round.minImpressions)} affichages par créa.{" "}
          <span className="cs-badge is-hypothesis">{KNOWLEDGE_LABELS.hypothesis}</span>
        </p>
        <ul className="cs-legend">
          {(["attention", "interest", "intention", "conversion"] as const).map((signal) => (
            <li key={signal}>
              <strong>{SIGNAL_LABELS[signal]}</strong> : {SIGNAL_NOTES[signal]}
            </li>
          ))}
        </ul>
      </section>

      {run.nextTestUnlocked && (
        <AssistantNote title="Prochain test">
          <p>{round.nextTest}</p>
        </AssistantNote>
      )}
    </>
  );
}
