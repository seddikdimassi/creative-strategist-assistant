import {
  FIXED_LOCKS,
  LOCK_KEYS,
  LOCK_LABELS,
  buildOutputs,
  checkAlignment,
  mainSpec,
  outputText,
  type EngineOutput,
} from "@jalgha/core";
import { useState } from "react";
import { CopyButton } from "../ui.js";
import type { StepProps } from "./types.js";

const STATE_LABELS: Readonly<Record<EngineOutput["state"], string>> = {
  ready: "Prêt",
  to_review: "À valider par un natif",
  not_requested: "Non demandée",
};

/**
 * Creative Prompt Engine : dix sorties, toutes tirées du même North Star.
 * Les verrous décident de ce qu'une régénération a le droit de changer.
 */
export function EngineStep({ run, dispatch }: StepProps) {
  const spec = mainSpec(run);
  const { concept } = run;
  // Une sortie ouverte à la fois : l'écran reste léger.
  const [openId, setOpenId] = useState<string | null>("copy");
  if (!spec || !concept) {
    return <p className="cs-muted">Choisis d'abord un angle dans la Creative Battle.</p>;
  }
  const outputs = buildOutputs(spec);
  const alignment = checkAlignment(spec, run.cards);

  return (
    <>
      <section className="cs-card cs-stack" aria-labelledby="cs-locks-title">
        <h2 id="cs-locks-title">Ce qui ne doit pas changer</h2>
        <p className="cs-hint">
          Verrouille ce que tu veux garder. « Régénérer » ne touche jamais à un élément verrouillé.
        </p>
        <div className="cs-locks">
          {LOCK_KEYS.map((key) => {
            const fixed = FIXED_LOCKS.includes(key);
            const locked = concept.locks[key];
            return (
              <button
                key={key}
                type="button"
                className="cs-lock"
                aria-pressed={locked}
                disabled={fixed}
                title={fixed ? "Toujours verrouillé : il vient du Creative North Star." : undefined}
                onClick={() => dispatch({ type: "toggle_lock", key })}
              >
                <span>{LOCK_LABELS[key]}</span>
                <span className="cs-lock-state">
                  {fixed ? "Toujours verrouillé" : locked ? "Verrouillé" : "Libre"}
                </span>
              </button>
            );
          })}
        </div>
        <div className="cs-actions">
          <button
            type="button"
            className="cs-btn cs-btn-secondary"
            onClick={() => dispatch({ type: "regenerate" })}
          >
            Régénérer
          </button>
          <span className="cs-muted">Version {concept.take + 1}</span>
        </div>
        {concept.lastChanges.length > 0 && (
          <div className="cs-changes" role="status">
            <strong>Ce qui a changé</strong>
            <ul className="cs-list">
              {concept.lastChanges.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="cs-card" aria-labelledby="cs-align-title">
        <h2 id="cs-align-title">
          Creative Alignment Score : {alignment.score}/{alignment.total}
        </h2>
        <p className="cs-hint">
          Ce score dit si la créa reste fidèle à ton North Star et aux règles. Ce n'est pas une
          prévision de performance.
        </p>
        <ul className="cs-checks">
          {alignment.items.map((item) => (
            <li key={item.id} className={item.ok ? "is-ok" : "is-ko"}>
              <strong>
                {item.ok ? "Tenu" : "À corriger"} · {item.label}
              </strong>
              <span>{item.detail}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="cs-outputs">
        {outputs.map((output) => (
          <details
            key={output.id}
            className="cs-card cs-output"
            open={openId === output.id}
            onToggle={(event) => {
              const { open } = event.currentTarget;
              setOpenId((current) => (open ? output.id : current === output.id ? null : current));
            }}
          >
            <summary>
              <span>{output.title}</span>
              <span className={`cs-tag is-${output.state}`}>{STATE_LABELS[output.state]}</span>
            </summary>
            <p className="cs-hint">{output.note}</p>
            <dl className="cs-lines">
              {output.lines.map((item, lineIndex) => (
                <div key={`${output.id}-${lineIndex}`}>
                  {item.label && <dt>{item.label}</dt>}
                  <dd dir="auto">{item.text}</dd>
                </div>
              ))}
            </dl>

            {output.id === "derja" && (
              <div className="cs-draft">
                <label htmlFor="cs-derja">Ta version en Derja</label>
                <textarea
                  id="cs-derja"
                  dir="auto"
                  rows={3}
                  value={concept.derjaDraft}
                  placeholder="Écris-la toi-même, ou avec un natif."
                  onChange={(event) =>
                    dispatch({ type: "set_draft", language: "derja", text: event.target.value })
                  }
                />
              </div>
            )}
            {output.id === "ar" &&
              (concept.arabicRequested ? (
                <div className="cs-draft">
                  <label htmlFor="cs-arabic">Ta version en arabe</label>
                  <textarea
                    id="cs-arabic"
                    dir="auto"
                    rows={3}
                    value={concept.arabicDraft}
                    placeholder="Écris-la toi-même, ou avec un natif."
                    onChange={(event) =>
                      dispatch({ type: "set_draft", language: "ar", text: event.target.value })
                    }
                  />
                  <button
                    type="button"
                    className="cs-btn cs-btn-quiet"
                    onClick={() => dispatch({ type: "request_arabic", requested: false })}
                  >
                    Ne plus demander la version arabe
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="cs-btn cs-btn-secondary"
                  onClick={() => dispatch({ type: "request_arabic", requested: true })}
                >
                  Demander la version arabe
                </button>
              ))}

            {output.state !== "not_requested" && <CopyButton text={outputText(output)} />}
          </details>
        ))}
      </div>
    </>
  );
}
