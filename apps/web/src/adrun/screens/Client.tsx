import { adQuestions, clientDone, currentPrompt, demoProduct, ficheLines } from "@jalgha/core";
import { useEffect, useId, useState, type FormEvent } from "react";
import { FicheBadge } from "../Fiche.js";
import { useT } from "../i18n.js";
import { Icon, Kicker } from "../ui.js";
import type { ScreenProps } from "./types.js";

/** Étape 2 : une question par écran, de grosses réponses à toucher, « Je ne sais pas » toujours permis. */
export function ClientScreen({ run, dispatch }: ScreenProps) {
  const t = useT();
  const writeId = useId();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const product = demoProduct(run.productId);
  const prompt = currentPrompt(run, product);
  const total = adQuestions(product).length;

  // Nouvelle question : on referme la saisie libre.
  useEffect(() => {
    setWriting(false);
    setText("");
  }, [run.question, run.challenged]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (text.trim() !== "") dispatch({ type: "answer", text });
  }

  return (
    <div className="ad-stack">
      <div className="ad-row-between">
        <Kicker>{t("client.kicker")}</Kicker>
        <p className="ad-small" aria-live="polite">
          {clientDone(run)
            ? t("client.done")
            : t("client.count", { index: run.question + 1, total })}
        </p>
      </div>

      {prompt ? (
        <>
          {run.lastAnswer !== "" && <p className="ad-said">{run.lastAnswer}</p>}
          {prompt.note !== "" && (
            <div className="ad-challenge" role="status">
              <p className="ad-challenge-label">{t("client.challenge")}</p>
              <p>{prompt.note}</p>
            </div>
          )}
          <h1 className="ad-question">{prompt.ask}</h1>
          <div className="ad-stack-s">
            {prompt.options.map((option) => (
              <button
                key={option}
                type="button"
                className="ad-answer"
                onClick={() => dispatch({ type: "answer", text: option })}
              >
                {option}
              </button>
            ))}
          </div>
          <div className="ad-grid-2">
            <button
              type="button"
              className="ad-ghost"
              onClick={() => dispatch({ type: "answer", text: null })}
            >
              {t("client.dontKnow")}
            </button>
            <button
              type="button"
              className="ad-accent"
              aria-expanded={writing}
              onClick={() => setWriting(!writing)}
            >
              {Icon.pen}
              {t("client.write")}
            </button>
          </div>
          {writing && (
            <form className="ad-stack-s" onSubmit={onSubmit}>
              <label htmlFor={writeId} className="ad-field-label">
                {t("client.writeLabel")}
              </label>
              <textarea
                id={writeId}
                className="ad-input ad-textarea"
                rows={3}
                maxLength={200}
                value={text}
                autoFocus
                onChange={(event) => setText(event.target.value)}
              />
              <button type="submit" className="ad-dark" disabled={text.trim() === ""}>
                {t("client.writeSend")}
              </button>
            </form>
          )}
        </>
      ) : (
        <div className="ad-card">
          <h1 className="ad-card-heading">{t("client.ready")}</h1>
          <ul className="ad-lines">
            {ficheLines(run).map((line) => (
              <li key={line.slot}>
                <span>
                  <span className="ad-line-label">{t(`slot.${line.slot}`)}</span>
                  <span>{line.text ?? t("notKnown")}</span>
                </span>
                <FicheBadge status={line.status} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
