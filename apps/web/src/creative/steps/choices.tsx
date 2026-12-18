import {
  AUDACITY_LABELS,
  BATTLEFIELDS,
  MODE_LABELS,
  MODE_NOTES,
  STRATEGIST_MODES,
  angle as findAngle,
  anglesFor,
  defendInBattle,
  recommendBattlefield,
  recommendationReason,
  type AngleCard,
} from "@jalgha/core";
import { AssistantNote, Choice } from "../ui.js";
import type { StepProps } from "./types.js";

/** Battlefield : trois ou quatre situations d'achat. Le commerçant choisit, l'assistant conteste. */
export function BattlefieldStep({ run, dispatch }: StepProps) {
  const recommended = recommendBattlefield(run.cards);
  return (
    <>
      <AssistantNote>
        <p>
          Je commencerais par « {recommended.title} », parce que {recommendationReason(run.cards)}.
          C'est toi qui choisis.
        </p>
      </AssistantNote>

      <div className="cs-options" role="radiogroup" aria-label="Battlefields">
        {BATTLEFIELDS.map((field) => (
          <button
            key={field.id}
            type="button"
            role="radio"
            aria-checked={run.battlefieldId === field.id}
            className="cs-option"
            onClick={() => dispatch({ type: "choose_battlefield", id: field.id })}
          >
            <span className="cs-option-head">
              <strong>« {field.title} »</strong>
              {field.id === recommended.id && <span className="cs-tag">Conseillé</span>}
            </span>
            <dl className="cs-facts">
              <div>
                <dt>Tension client</dt>
                <dd>{field.tension}</dd>
              </div>
              <div>
                <dt>Preuve disponible</dt>
                <dd>{field.proof}</dd>
              </div>
              <div>
                <dt>Difficulté de production</dt>
                <dd>{field.difficulty}</dd>
              </div>
              <div>
                <dt>Risque de claim</dt>
                <dd>{field.claimRisk}</dd>
              </div>
              <div>
                <dt>Intérêt stratégique</dt>
                <dd>{field.interest}</dd>
              </div>
            </dl>
          </button>
        ))}
      </div>
      <p className="cs-hint">
        Un « claim », c'est une promesse faite au client. Plus le risque est élevé, plus il faut une
        preuve solide avant de la faire.
      </p>

      {run.battlefieldId !== null && (
        <div className="cs-actions">
          <button
            type="button"
            className="cs-btn cs-btn-secondary"
            onClick={() => dispatch({ type: "challenge_battlefield" })}
          >
            Challenge ce choix
          </button>
        </div>
      )}
      {run.battlefieldChallenge !== null && (
        <AssistantNote tone="challenge" title="Je challenge ton choix">
          <p>{run.battlefieldChallenge}</p>
        </AssistantNote>
      )}
    </>
  );
}

function AngleFacts({ item }: { readonly item: AngleCard }) {
  return (
    <dl className="cs-facts">
      <div>
        <dt>Pourquoi maintenant</dt>
        <dd>{item.whyNow}</dd>
      </div>
      <div>
        <dt>Preuve nécessaire</dt>
        <dd>{item.proofNeeded}</dd>
      </div>
      <div>
        <dt>Coût de production estimé</dt>
        <dd>{item.production}</dd>
      </div>
      <div>
        <dt>Ce que le test apprend</dt>
        <dd>{item.learns}</dd>
      </div>
    </dl>
  );
}

/** Angle Lab : quatre angles au plus, selon le mode. On en garde deux pour la Creative Battle. */
export function AngleLabStep({ run, dispatch }: StepProps) {
  const angles = anglesFor(run.battlefieldId, run.mode);
  return (
    <>
      <div className="cs-card cs-compact">
        <Choice
          label="Ton strategist"
          value={run.mode}
          options={STRATEGIST_MODES.map((id) => ({
            id,
            label: MODE_LABELS[id],
            hint: MODE_NOTES[id],
          }))}
          onChange={(mode) => dispatch({ type: "set_settings", mode })}
        />
      </div>

      <p className="cs-muted" role="status">
        {run.shortlist.length} angle{run.shortlist.length > 1 ? "s" : ""} gardé
        {run.shortlist.length > 1 ? "s" : ""} sur 2 pour la Creative Battle.
      </p>

      <ul className="cs-options">
        {angles.map((item) => {
          const kept = run.shortlist.includes(item.id);
          return (
            <li key={item.id} className={`cs-option${kept ? " is-kept" : ""}`}>
              <span className="cs-option-head">
                <strong>{item.name}</strong>
                <span className={`cs-tag is-level-${item.audacity}`}>
                  Audace : {AUDACITY_LABELS[item.audacity]}
                </span>
              </span>
              <p className="cs-strategy">{item.strategy}</p>
              <AngleFacts item={item} />
              <button
                type="button"
                className="cs-btn cs-btn-secondary"
                aria-pressed={kept}
                onClick={() => dispatch({ type: "toggle_shortlist", angleId: item.id })}
              >
                {kept ? "Gardé pour la Battle" : "Garder pour la Battle"}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Creative Battle : deux angles face à face. L'assistant peut en défendre un ; le commerçant décide. */
export function BattleStep({ run, dispatch }: StepProps) {
  const [first, second] = run.shortlist.map((id) => findAngle(id));
  if (!first || !second) {
    return <p className="cs-muted">Garde deux angles dans l'Angle Lab pour lancer la Battle.</p>;
  }
  const opinion = defendInBattle(first, second, run.cards, run.mode, run.challenge);
  return (
    <>
      <h2 className="cs-versus">
        {first.short} <span>vs</span> {second.short}
      </h2>
      <p className="cs-lede">Laquelle veux-tu tester en premier ?</p>

      <div className="cs-battle">
        {[first, second].map((item) => {
          const picked = run.angleId === item.id;
          return (
            <article key={item.id} className={`cs-option${picked ? " is-kept" : ""}`}>
              <span className="cs-option-head">
                <strong>{item.name}</strong>
                <span className={`cs-tag is-level-${item.audacity}`}>
                  {AUDACITY_LABELS[item.audacity]}
                </span>
              </span>
              <blockquote className="cs-hook">{item.hooks.simple}</blockquote>
              <p className="cs-strategy">{item.strategy}</p>
              <dl className="cs-facts">
                <div>
                  <dt>Promesse autorisée</dt>
                  <dd>{item.promise[0]}</dd>
                </div>
                <div>
                  <dt>Preuve nécessaire</dt>
                  <dd>{item.proofNeeded}</dd>
                </div>
                <div>
                  <dt>Ce que le test apprend</dt>
                  <dd>{item.learns}</dd>
                </div>
              </dl>
              <button
                type="button"
                className="cs-btn cs-btn-secondary"
                aria-pressed={picked}
                onClick={() => dispatch({ type: "pick_angle", angleId: item.id })}
              >
                {picked ? "Choisie pour le premier test" : "Tester celle-ci en premier"}
              </button>
            </article>
          );
        })}
      </div>

      <AssistantNote tone="challenge" title="Mon avis">
        <p>{opinion.text}</p>
      </AssistantNote>
    </>
  );
}
