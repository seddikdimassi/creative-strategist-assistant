import { adProgress, adRunTitle, type AdRun } from "@jalgha/core";
import { useState } from "react";
import { UI_LANGUAGES, translatedShare, useT, type UiLanguage } from "./i18n.js";
import { Badge, Icon, Kicker, shortDate } from "./ui.js";

export const AD_HOME_HREF = "#/pub";
export const adRunHref = (id: string): string => `#/pub/${encodeURIComponent(id)}`;
/** Le parcours détaillé en 11 étapes reste disponible à son adresse. */
const LEGACY_HREF = "#/creative";

/** Accueil : un gros bouton « Nouvelle pub », puis les runs en cours. */
export function AdHome(props: {
  readonly runs: readonly AdRun[];
  readonly language: UiLanguage;
  readonly onLanguage: (language: UiLanguage) => void;
  readonly onNew: () => void;
  readonly onDelete: (id: string) => void;
}) {
  const { runs, language, onLanguage, onNew, onDelete } = props;
  const t = useT();
  const [deleting, setDeleting] = useState<string | null>(null);

  return (
    <div className="ad-stack ad-home">
      <div className="ad-row-between">
        <Kicker>{t("brand")}</Kicker>
        <div className="ad-switch" role="group" aria-label={t("lang.label")}>
          {UI_LANGUAGES.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={language === item}
              onClick={() => onLanguage(item)}
            >
              {t(`lang.${item}`)}
            </button>
          ))}
        </div>
      </div>
      {translatedShare(language) < 1 && <p className="ad-note">{t("lang.note")}</p>}

      <h1 className="ad-hero">{t("home.title")}</h1>
      <p className="ad-lede is-large">{t("home.lede")}</p>
      <button type="button" className="ad-primary is-tall" onClick={onNew}>
        {Icon.plus}
        {t("home.new")}
      </button>

      <h2 className="ad-label">{t("home.runs")}</h2>
      {runs.length === 0 ? (
        <p className="ad-lede">{t("home.empty")}</p>
      ) : (
        <ul className="ad-runs">
          {runs.map((run) => {
            const progress = adProgress(run);
            const title = adRunTitle(run) ?? t("home.untitled");
            return (
              <li key={run.id}>
                <a className="ad-card ad-run" href={adRunHref(run.id)}>
                  <span className="ad-row-between">
                    <strong>{title}</strong>
                    <Badge tone={progress.adsReady ? "ok" : "mute"}>
                      {progress.adsReady ? t("home.adsReady") : t("home.inProgress")}
                    </Badge>
                  </span>
                  <span className="ad-small">
                    {progress.step > 4
                      ? t("home.stepResults")
                      : t("home.step", { step: progress.step })}
                    {" · "}
                    {t("home.modified", { date: shortDate(run.updatedAt) })}
                  </span>
                  <span className="ad-bar">
                    <span style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
                  </span>
                </a>
                {deleting === run.id ? (
                  <button
                    type="button"
                    className="ad-text-btn is-danger"
                    onClick={() => onDelete(run.id)}
                  >
                    {t("home.deleteConfirm")}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ad-text-btn is-mute"
                    aria-label={`${t("home.delete")} : ${title}`}
                    onClick={() => setDeleting(run.id)}
                  >
                    {t("home.delete")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="ad-small">{t("home.demo")}</p>
      <p className="ad-small">
        <a href={LEGACY_HREF}>{t("home.legacy")}</a>
      </p>
    </div>
  );
}
