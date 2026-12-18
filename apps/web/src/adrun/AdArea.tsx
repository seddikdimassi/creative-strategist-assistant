import { applyAdAction, createAdRun, type AdAction, type AdRun } from "@jalgha/core";
import { useCallback, useRef, useState } from "react";
import { AD_HOME_HREF, AdHome, adRunHref } from "./AdHome.js";
import { AdRunScreen } from "./AdRunScreen.js";
import { TextContext, UI_DIRECTION, translate, type Translate, type UiLanguage } from "./i18n.js";
import { loadAdRuns, loadUiLanguage, saveAdRuns, saveUiLanguage, sortAdRuns } from "./store.js";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/newsreader/wght.css";
import "./adrun.css";

export type AdView = { readonly page: "ads" } | { readonly page: "ad"; readonly id: string };

/**
 * Parcours « Creative Strategist v2 » : 4 étapes + Résultats, pensé pour le téléphone. Les runs
 * vivent dans le navigateur : chaque réponse est enregistrée tout de suite, sans appel au serveur.
 */
export function AdArea(props: {
  readonly userId: string;
  readonly view: AdView;
  readonly go: (hash: string) => void;
}) {
  const { userId, view, go } = props;
  const [runs, setRuns] = useState<readonly AdRun[]>(() => sortAdRuns(loadAdRuns(userId)));
  const [saved, setSaved] = useState(true);
  const [language, setLanguage] = useState<UiLanguage>(loadUiLanguage);
  // Dernier état connu, pour enchaîner deux actions sans attendre un nouvel affichage.
  const latest = useRef(runs);
  const t = useCallback<Translate>((key, vars) => translate(language, key, vars), [language]);

  function commit(next: readonly AdRun[]) {
    latest.current = next;
    setRuns(next);
    setSaved(saveAdRuns(userId, next));
  }

  function onNew() {
    const run = createAdRun({ id: crypto.randomUUID(), now: new Date().toISOString() });
    commit([run, ...latest.current]);
    go(adRunHref(run.id));
  }

  function onLanguage(next: UiLanguage) {
    setLanguage(next);
    saveUiLanguage(next);
  }

  const run = view.page === "ad" ? runs.find((item) => item.id === view.id) : undefined;

  return (
    <TextContext.Provider value={t}>
      <div dir={UI_DIRECTION[language]}>
        {run ? (
          <AdRunScreen
            run={run}
            saved={saved}
            onHome={() => go(AD_HOME_HREF)}
            dispatch={(action: AdAction) =>
              commit(
                latest.current.map((item) =>
                  item.id === run.id ? applyAdAction(item, action, new Date().toISOString()) : item,
                ),
              )
            }
          />
        ) : (
          <main className="ad ad-main is-home">
            {view.page === "ad" ? (
              <div className="ad-stack">
                <p className="ad-lede">{t("home.missing")}</p>
                <a className="ad-primary" href={AD_HOME_HREF}>
                  {t("home.backHome")}
                </a>
              </div>
            ) : (
              <AdHome
                runs={sortAdRuns(runs)}
                language={language}
                onLanguage={onLanguage}
                onNew={onNew}
                onDelete={(id) => commit(latest.current.filter((item) => item.id !== id))}
              />
            )}
          </main>
        )}
      </div>
    </TextContext.Provider>
  );
}
