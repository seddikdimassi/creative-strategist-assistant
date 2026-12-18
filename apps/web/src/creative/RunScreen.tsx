import {
  CARD_IDS,
  CARD_LABELS,
  CHALLENGE_LABELS,
  CHALLENGE_LEVELS,
  DEADLINE_LABELS,
  MODE_LABELS,
  OBJECTIVE_LABELS,
  RESOURCE_LABELS,
  RUN_STEPS,
  STEP_CTA,
  STEP_LABELS,
  STEP_NOTES,
  STRATEGIST_MODES,
  angle as findAngle,
  battlefield as findBattlefield,
  blocker,
  canVisit,
  demoProduct,
  formatUsd,
  priceText,
  runProgress,
  type ChallengeLevel,
  type CreativeRun,
  type RunAction,
  type RunStep,
  type StrategistMode,
} from "@jalgha/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { HOME_HREF } from "./CreativeHome.js";
import { ConceptStep } from "./steps/Concept.js";
import { DiagnosticStep } from "./steps/Diagnostic.js";
import { EngineStep } from "./steps/Engine.js";
import { AngleLabStep, BattleStep, BattlefieldStep } from "./steps/choices.js";
import { AnalysisStep, MissionStep } from "./steps/early.js";
import { BudgetStep, LaunchStep, LearningStep } from "./steps/late.js";
import type { StepProps } from "./steps/types.js";
import { StatusBadge } from "./ui.js";

const STEP_VIEWS: Readonly<Record<RunStep, (props: StepProps) => ReactNode>> = {
  mission: MissionStep,
  analysis: AnalysisStep,
  diagnostic: DiagnosticStep,
  battlefield: BattlefieldStep,
  angle_lab: AngleLabStep,
  battle: BattleStep,
  concept: ConceptStep,
  engine: EngineStep,
  budget: BudgetStep,
  launch: LaunchStep,
  learning: LearningStep,
};

/** Panneau « Ce que l'assistant comprend » : chaque information avec sa provenance. */
function Understanding({ run, dispatch }: StepProps) {
  const product = demoProduct(run.productId);
  const field = findBattlefield(run.battlefieldId);
  const picked = findAngle(run.angleId);
  const { mission } = run;
  return (
    <>
      <h2>Ce que l'assistant comprend</h2>
      <p className="cs-panel-product">
        <strong>{product.shortName}</strong> · {product.format} · {priceText(product)}{" "}
        <StatusBadge status="observed" />
      </p>
      {mission && (
        <p className="cs-muted">
          {OBJECTIVE_LABELS[mission.objective]} ·{" "}
          {mission.budget.kind === "amount" ? formatUsd(mission.budget.usd) : "budget à décider"} ·{" "}
          {DEADLINE_LABELS[mission.deadline]} · {RESOURCE_LABELS[mission.resources]}
        </p>
      )}
      {field && (
        <p className="cs-panel-choice">
          <span>Battlefield</span>« {field.title} »
        </p>
      )}
      {picked && (
        <p className="cs-panel-choice">
          <span>Angle</span>
          {picked.name}
        </p>
      )}
      <ul className="cs-cards">
        {CARD_IDS.map((id) => {
          const card = run.cards[id];
          return (
            <li key={id}>
              <span className="cs-card-head">
                <strong>{CARD_LABELS[id]}</strong>
                <StatusBadge status={card.status} />
              </span>
              <span dir="auto" className={card.text === null ? "cs-muted" : undefined}>
                {card.text ?? "Pas encore connu."}
              </span>
              {card.note !== null && <span className="cs-hint">{card.note}</span>}
            </li>
          );
        })}
      </ul>
      <div className="cs-panel-settings">
        <label htmlFor="cs-set-mode">Strategist</label>
        <select
          id="cs-set-mode"
          value={run.mode}
          onChange={(event) =>
            dispatch({ type: "set_settings", mode: event.target.value as StrategistMode })
          }
        >
          {STRATEGIST_MODES.map((id) => (
            <option key={id} value={id}>
              {MODE_LABELS[id]}
            </option>
          ))}
        </select>
        <label htmlFor="cs-set-challenge">Challenge</label>
        <select
          id="cs-set-challenge"
          value={run.challenge}
          onChange={(event) =>
            dispatch({ type: "set_settings", challenge: event.target.value as ChallengeLevel })
          }
        >
          {CHALLENGE_LEVELS.map((id) => (
            <option key={id} value={id}>
              {CHALLENGE_LABELS[id]}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/**
 * Un Creative Run : en-tête minimal (nom, progression), colonne centrale, panneau de droite
 * (tiroir sur mobile), et une barre du bas avec l'action principale et l'état d'enregistrement.
 */
export function RunScreen(props: {
  readonly run: CreativeRun;
  readonly dispatch: (action: RunAction) => void;
  /** `false` : le navigateur a refusé d'enregistrer. */
  readonly saved: boolean;
  readonly onHome: () => void;
}) {
  const { run, dispatch, saved, onHome } = props;
  const [panelOpen, setPanelOpen] = useState(false);
  const rail = useRef<HTMLElement>(null);
  const progress = runProgress(run);
  const missing = blocker(run);
  const Step = STEP_VIEWS[run.step];
  const last = run.step === "learning";
  const previous = RUN_STEPS[RUN_STEPS.indexOf(run.step) - 1];

  useEffect(() => {
    // Chaque étape commence en haut de page.
    if (import.meta.env.MODE !== "test") window.scrollTo({ top: 0 });
    // Sur mobile, les étapes défilent en bandeau : on garde l'étape en cours visible.
    rail.current
      ?.querySelector('[aria-current="step"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "center" });
    setPanelOpen(false);
  }, [run.step]);

  const primary = last
    ? run.nextTestUnlocked
      ? { label: "Retour à mes Creative Runs", action: onHome }
      : { label: STEP_CTA.learning, action: () => dispatch({ type: "unlock_next_test" }) }
    : { label: STEP_CTA[run.step], action: () => dispatch({ type: "advance" }) };

  return (
    <div className="cs cs-run">
      <header className="cs-runbar">
        <a
          className="cs-brand"
          href={HOME_HREF}
          aria-label="Creative Strategist Assistant, accueil"
        >
          <span aria-hidden="true">←</span>{" "}
          <span className="cs-brand-name">Creative Strategist Assistant</span>
        </a>
        <strong className="cs-run-name">{run.name}</strong>
        <span className="cs-run-step">
          Étape {progress.position} sur {progress.total}
        </span>
        <button
          type="button"
          className="cs-btn cs-btn-quiet cs-panel-toggle"
          aria-expanded={panelOpen}
          onClick={() => setPanelOpen((open) => !open)}
        >
          Ce qu'il comprend
        </button>
        <span
          className="cs-progress"
          role="progressbar"
          aria-label="Progression du Creative Run"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.percent}
        >
          <span style={{ width: `${progress.percent}%` }} />
        </span>
      </header>

      <div className="cs-layout">
        <nav className="cs-rail" aria-label="Étapes" ref={rail}>
          <ol>
            {RUN_STEPS.map((step, index) => (
              <li key={step}>
                <button
                  type="button"
                  aria-current={run.step === step ? "step" : undefined}
                  disabled={!canVisit(run, step)}
                  onClick={() => dispatch({ type: "go", step })}
                >
                  <span className="cs-rail-num">{index + 1}</span>
                  {STEP_LABELS[step]}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <main className="cs-main">
          <header className="cs-step-head">
            <p className="cs-eyebrow">
              Étape {progress.position} sur {progress.total}
            </p>
            <h1>{STEP_LABELS[run.step]}</h1>
            <p className="cs-lede">{STEP_NOTES[run.step]}</p>
          </header>
          <Step run={run} dispatch={dispatch} />
        </main>

        <aside
          className={`cs-panel${panelOpen ? " is-open" : ""}`}
          aria-label="Ce que l'assistant comprend"
        >
          <button
            type="button"
            className="cs-btn cs-btn-quiet cs-panel-close"
            onClick={() => setPanelOpen(false)}
          >
            Fermer
          </button>
          <Understanding run={run} dispatch={dispatch} />
        </aside>
      </div>

      <footer className="cs-bottombar">
        <span className={`cs-save${saved ? "" : " is-failed"}`} role="status">
          {saved ? "Enregistré dans ce navigateur" : "Enregistrement impossible dans ce navigateur"}
        </span>
        {missing !== null && !last && <span className="cs-missing">{missing}</span>}
        <span className="cs-bottom-actions">
          {previous && (
            <button
              type="button"
              className="cs-btn cs-btn-quiet"
              onClick={() => dispatch({ type: "go", step: previous })}
            >
              Retour
            </button>
          )}
          <button
            type="button"
            className="cs-btn cs-btn-primary"
            disabled={!last && missing !== null}
            onClick={primary.action}
          >
            {primary.label}
          </button>
        </span>
      </footer>
    </div>
  );
}
