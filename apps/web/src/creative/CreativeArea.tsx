import { applyRunAction, createRun, type CreativeRun, type RunAction } from "@jalgha/core";
import { useRef, useState } from "react";
import { CreativeHome, HOME_HREF, runHref } from "./CreativeHome.js";
import { RunScreen } from "./RunScreen.js";
import { loadRuns, saveRuns, sortRuns } from "./session.js";
import { StartCreative, type StartChoice } from "./StartCreative.js";
import "./creative.css";

export type CreativeView =
  | { readonly page: "creative" }
  | { readonly page: "creative-new" }
  | { readonly page: "run"; readonly id: string };

/**
 * Parcours « Start Creative » (prototype, phase 1). Les runs vivent dans le navigateur :
 * chaque modification est enregistrée tout de suite, sans appel au serveur.
 */
export function CreativeArea(props: {
  readonly userId: string;
  readonly view: CreativeView;
  readonly go: (hash: string) => void;
}) {
  const { userId, view, go } = props;
  const [runs, setRuns] = useState<readonly CreativeRun[]>(() => sortRuns(loadRuns(userId)));
  const [saved, setSaved] = useState(true);
  // Dernier état connu, pour enchaîner deux actions sans attendre un nouvel affichage.
  const latest = useRef(runs);

  function commit(next: readonly CreativeRun[]) {
    latest.current = next;
    setRuns(next);
    setSaved(saveRuns(userId, next));
  }

  function onStart(choice: StartChoice) {
    const run = createRun({
      id: crypto.randomUUID(),
      now: new Date().toISOString(),
      number: latest.current.length + 1,
      ...choice,
    });
    commit([run, ...latest.current]);
    go(runHref(run.id));
  }

  if (view.page === "creative-new") {
    return (
      <main>
        <StartCreative onStart={onStart} />
      </main>
    );
  }

  if (view.page === "run") {
    const run = runs.find((item) => item.id === view.id);
    if (!run) {
      return (
        <main>
          <div className="cs cs-home">
            <p className="cs-muted">Ce Creative Run n'existe pas dans ce navigateur.</p>
            <p>
              <a className="cs-btn cs-btn-primary" href={HOME_HREF}>
                Retour à mes Creative Runs
              </a>
            </p>
          </div>
        </main>
      );
    }
    const dispatch = (action: RunAction) =>
      commit(
        latest.current.map((item) =>
          item.id === run.id ? applyRunAction(item, action, new Date().toISOString()) : item,
        ),
      );
    return <RunScreen run={run} dispatch={dispatch} saved={saved} onHome={() => go(HOME_HREF)} />;
  }

  return (
    <main>
      <CreativeHome
        runs={sortRuns(runs)}
        onDelete={(id) => commit(latest.current.filter((item) => item.id !== id))}
      />
    </main>
  );
}
