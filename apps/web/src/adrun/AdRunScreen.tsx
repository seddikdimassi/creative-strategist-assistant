import {
  AD_MOMENTS,
  SCREEN_MOMENT,
  adBlocked,
  demoProduct,
  ficheCount,
  type AdAction,
  type AdRun,
  type AdScreen,
} from "@jalgha/core";
import { useCallback, useEffect, useState } from "react";
import { FicheSheet } from "./Fiche.js";
import { useT, type TextKey } from "./i18n.js";
import { AdsScreen } from "./screens/Ads.js";
import { CapScreen, DuelScreen, TerrainScreen } from "./screens/Angle.js";
import { ClientScreen } from "./screens/Client.js";
import { ProductScreen } from "./screens/Product.js";
import { ResultsScreen } from "./screens/Results.js";
import { Icon } from "./ui.js";

const CTA: Readonly<Record<AdScreen, TextKey>> = {
  product: "cta.product",
  client: "cta.client",
  terrain: "cta.terrain",
  duel: "cta.duel",
  cap: "cta.cap",
  ads: "cta.ads",
  results: "cta.results",
};

/**
 * Un run, en plein écran : en-tête (retour, produit, « Fiche n/6 »), barre de progression en cinq
 * segments, l'écran en cours, et une seule action principale fixée en bas.
 */
export function AdRunScreen(props: {
  readonly run: AdRun;
  readonly dispatch: (action: AdAction) => void;
  readonly saved: boolean;
  readonly onHome: () => void;
}) {
  const { run, dispatch, saved, onHome } = props;
  const t = useT();
  const [sheet, setSheet] = useState(false);
  const closeSheet = useCallback(() => setSheet(false), []);
  const moment = AD_MOMENTS.indexOf(SCREEN_MOMENT[run.screen]);
  const blocked = adBlocked(run);
  const screen = { run, dispatch };

  // Chaque écran s'ouvre en haut de page.
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [run.screen]);

  return (
    <div className="ad ad-page">
      <header className="ad-top">
        <div className="ad-top-row">
          <button
            type="button"
            className="ad-icon-btn"
            aria-label={t("back")}
            onClick={() => (run.screen === "product" ? onHome() : dispatch({ type: "back" }))}
          >
            {Icon.back}
          </button>
          <strong className="ad-top-title">
            {run.pageRead ? demoProduct(run.productId).shortName : t("home.untitled")}
          </strong>
          <button
            type="button"
            className="ad-fiche-btn"
            aria-haspopup="dialog"
            onClick={() => setSheet(true)}
          >
            {Icon.doc}
            {t("fiche.button", { count: ficheCount(run) })}
          </button>
        </div>
        <ol className="ad-progress" aria-label={t("progress.label")}>
          {AD_MOMENTS.map((item, index) => (
            <li
              key={item}
              className={index < moment ? "is-done" : index === moment ? "is-current" : ""}
              aria-current={index === moment ? "step" : undefined}
            >
              <span className="ad-progress-bar" />
              {t(`moment.${item}`)}
            </li>
          ))}
        </ol>
      </header>

      <main className="ad-main">
        {run.screen === "product" && <ProductScreen {...screen} />}
        {run.screen === "client" && <ClientScreen {...screen} />}
        {run.screen === "terrain" && <TerrainScreen {...screen} />}
        {run.screen === "duel" && <DuelScreen {...screen} />}
        {run.screen === "cap" && <CapScreen {...screen} />}
        {run.screen === "ads" && <AdsScreen {...screen} />}
        {run.screen === "results" && <ResultsScreen {...screen} />}
      </main>

      <div className="ad-cta">
        <button
          type="button"
          className="ad-primary"
          disabled={blocked}
          onClick={() => dispatch({ type: run.screen === "results" ? "next_test" : "advance" })}
        >
          {t(CTA[run.screen])}
        </button>
      </div>

      {sheet && <FicheSheet run={run} saved={saved} onClose={closeSheet} />}
    </div>
  );
}
