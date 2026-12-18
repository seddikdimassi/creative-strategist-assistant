import {
  CHALLENGE_LABELS,
  CHALLENGE_LEVELS,
  CHALLENGE_NOTES,
  MAX_ANSWER_LENGTH,
} from "@jalgha/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Choice } from "../ui.js";
import type { StepProps } from "./types.js";

/**
 * Diagnostic : une conversation, une question à la fois. L'assistant conteste une réponse trop
 * vague ; ses contestations sont visibles comme telles. On peut toujours passer à la suite.
 */
export function DiagnosticStep({ run, dispatch }: StepProps) {
  const { turns, done } = run.diagnostic;
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const last = turns[turns.length - 1];
  const suggestions = !done && last?.from === "assistant" ? last.suggestions : [];

  // On suit la conversation quand elle avance, sans faire défiler l'écran à l'ouverture de l'étape.
  const seen = useRef(turns.length);
  useEffect(() => {
    if (turns.length === seen.current) return;
    seen.current = turns.length;
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [turns.length]);

  function send(text: string) {
    if (text.trim() === "") return;
    dispatch({ type: "answer", text });
    setDraft("");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(draft);
  }

  return (
    <>
      <div className="cs-card cs-compact">
        <Choice
          label="Niveau de challenge"
          value={run.challenge}
          options={CHALLENGE_LEVELS.map((id) => ({
            id,
            label: CHALLENGE_LABELS[id],
            hint: CHALLENGE_NOTES[id],
          }))}
          onChange={(challenge) => dispatch({ type: "set_settings", challenge })}
        />
      </div>

      <div className="cs-chat" role="log" aria-live="polite" aria-label="Conversation">
        {turns.map((turn, index) => (
          <div
            key={index}
            className={`cs-turn is-${turn.from}${turn.kind === "challenge" ? " is-challenge" : ""}`}
          >
            {turn.kind === "challenge" && <span className="cs-turn-tag">Je te challenge</span>}
            <p dir="auto">{turn.text}</p>
          </div>
        ))}
        <div ref={end} />
      </div>

      {done ? (
        <p className="cs-muted">
          Le diagnostic est terminé. Tu peux corriger une carte plus tard, depuis le Creative North
          Star.
        </p>
      ) : (
        <form className="cs-answer" onSubmit={onSubmit}>
          {suggestions.length > 0 && (
            <div className="cs-chips" role="group" aria-label="Réponses proposées">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="cs-chip"
                  onClick={() => send(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <label htmlFor="cs-answer" className="cs-visually-hidden">
            Ta réponse
          </label>
          <div className="cs-answer-row">
            <textarea
              id="cs-answer"
              dir="auto"
              rows={2}
              maxLength={MAX_ANSWER_LENGTH}
              placeholder="Écris ta réponse, ou choisis-en une au-dessus."
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send(draft);
                }
              }}
            />
            <button
              type="submit"
              className="cs-btn cs-btn-secondary"
              disabled={draft.trim() === ""}
            >
              Envoyer
            </button>
          </div>
        </form>
      )}
    </>
  );
}
