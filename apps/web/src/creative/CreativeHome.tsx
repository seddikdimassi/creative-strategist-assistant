import { RUN_STEPS, STEP_LABELS, runProgress, type CreativeRun } from "@jalgha/core";
import { shortDate } from "./ui.js";

export const runHref = (id: string): string => `#/creative/${encodeURIComponent(id)}`;
export const NEW_RUN_HREF = "#/creative/nouveau";
export const HOME_HREF = "#/creative";

/** Accueil : une phrase, un bouton, puis les sessions en cours. */
export function CreativeHome(props: {
  readonly runs: readonly CreativeRun[];
  readonly onDelete: (id: string) => void;
}) {
  const { runs, onDelete } = props;
  const withResults = runs.find((run) => run.reached === RUN_STEPS[RUN_STEPS.length - 1]);

  return (
    <div className="cs cs-home">
      <section className="cs-hero">
        <p className="cs-eyebrow">Creative Strategist Assistant</p>
        <h1>Find the angle. Build the test. Learn faster.</h1>
        <p className="cs-lede">
          Trouve l'angle qui fait vendre ton produit, prépare un test simple, et apprends de chaque
          résultat.
        </p>
        <a className="cs-btn cs-btn-primary cs-btn-large" href={NEW_RUN_HREF}>
          Start Creative
        </a>
      </section>

      <section aria-labelledby="cs-runs-title">
        <h2 id="cs-runs-title">Mes Creative Runs</h2>
        {runs.length === 0 ? (
          <p className="cs-muted">
            Un Creative Run, c'est une session de travail sur un produit : de la Mission au Launch
            Brief. Tu n'en as pas encore.
          </p>
        ) : (
          <ul className="cs-runs">
            {runs.map((run) => {
              const progress = runProgress(run);
              return (
                <li key={run.id} className="cs-run-card">
                  <a href={runHref(run.id)} className="cs-run-link">
                    <strong>{run.name}</strong>
                    <span className="cs-muted">
                      {STEP_LABELS[run.step]} · étape {progress.position} sur {progress.total} ·
                      modifié le {shortDate(run.updatedAt)}
                    </span>
                    <span
                      className="cs-progress"
                      role="progressbar"
                      aria-label={`Progression de ${run.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress.percent}
                    >
                      <span style={{ width: `${progress.percent}%` }} />
                    </span>
                  </a>
                  <button
                    type="button"
                    className="cs-btn cs-btn-quiet"
                    aria-label={`Supprimer ${run.name}`}
                    onClick={() => {
                      if (window.confirm(`Supprimer « ${run.name} » ?`)) onDelete(run.id);
                    }}
                  >
                    Supprimer
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <nav className="cs-secondary" aria-label="Autres accès">
        <a href="#/travaux">Produits</a>
        {withResults ? (
          <a href={runHref(withResults.id)}>Résultats</a>
        ) : (
          <span className="cs-muted">Résultats : après ton premier test</span>
        )}
      </nav>

      <p className="cs-muted cs-proto">
        Prototype : le parcours fonctionne avec un exemple (Nour Éclat Net, produit fictif). Rien
        n'est envoyé ni généré par une IA, et tes sessions sont enregistrées dans ce navigateur
        seulement.
      </p>
    </div>
  );
}
