import {
  AD_LANGUAGES,
  PASTE_KEYS,
  TN_MARKET,
  adBriefText,
  adHook,
  adPaste,
  adScript,
  adShots,
  budgetChoices,
  formatUsd,
  parseAmount,
  testPlan,
  type DraftLanguage,
  type TestRole,
} from "@jalgha/core";
import { useId, useState } from "react";
import { useT } from "../i18n.js";
import { Badge, CopyButton, Icon, Kicker, type Tone } from "../ui.js";
import type { ScreenProps } from "./types.js";

const TABS = ["film", "paste", "plan"] as const;
type Tab = (typeof TABS)[number];

const ROLE_TONE: Readonly<Record<TestRole, Tone>> = {
  exploit: "ok",
  iterate: "info",
  explore: "warn",
};

/** « À filmer » : le hook qu'on peut verrouiller, le script minuté, les plans à cocher. */
function FilmTab({ run, dispatch }: ScreenProps) {
  const t = useT();
  const [changed, setChanged] = useState(false);
  const locked = run.lockedHook !== null;
  return (
    <>
      <div className="ad-card ad-stack-s">
        <div className="ad-row-between">
          <p className="ad-label">{t("ads.hook")}</p>
          <button
            type="button"
            className={`ad-pill${locked ? " is-on" : ""}`}
            aria-pressed={locked}
            onClick={() => dispatch({ type: "toggle_hook_lock" })}
          >
            {Icon.lock}
            {locked ? t("ads.locked") : t("ads.lock")}
          </button>
        </div>
        <blockquote className="ad-hook is-plain">« {adHook(run)} »</blockquote>
      </div>

      <div className="ad-card">
        <p className="ad-label">{t("ads.script")}</p>
        <ol className="ad-script">
          {(adScript(run) ?? []).map((line) => (
            <li key={line.part}>
              <span className="ad-script-when">
                <strong>{line.time}</strong>
                <span>{t(`part.${line.part}`)}</span>
              </span>
              <span>{line.text}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="ad-card">
        <p className="ad-label">{t("ads.shots")}</p>
        <ul className="ad-shots">
          {adShots(run).map((shot, index) => {
            const done = run.shotsDone.includes(index);
            return (
              <li key={shot}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={done}
                  className="ad-shot"
                  onClick={() => dispatch({ type: "toggle_shot", index })}
                >
                  <span className="ad-box">{Icon.check}</span>
                  <span>{shot}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <button
        type="button"
        className="ad-ghost"
        onClick={() => {
          dispatch({ type: "next_version" });
          setChanged(true);
        }}
      >
        {Icon.again}
        {t("ads.version", { version: run.version })}
      </button>
      {changed && (
        <p className="ad-small" role="status">
          {locked ? t("ads.versionLocked") : t("ads.versionChanged")}
        </p>
      )}
    </>
  );
}

/** « À coller » : les trois textes, chacun avec « Copier ». Derja et arabe : le commerçant écrit. */
function PasteTab({ run, dispatch }: ScreenProps) {
  const t = useT();
  const draftId = useId();
  const paste = adPaste(run);
  const language = run.adLanguage;
  const draft: DraftLanguage | null = language === "fr" ? null : language;

  return (
    <>
      {draft !== null && (
        <div className="ad-card ad-stack-s">
          <div className="ad-row-between">
            <label htmlFor={draftId} className="ad-label">
              {t("draft.title", { language: t(`adLanguage.${draft}`) })}
            </label>
            <Badge tone="warn">{t("draft.badge")}</Badge>
          </div>
          <p className="ad-small">{t("draft.note")}</p>
          <textarea
            id={draftId}
            className="ad-input ad-textarea"
            rows={4}
            dir="auto"
            placeholder={t("draft.placeholder")}
            value={run.drafts[draft]}
            onChange={(event) =>
              dispatch({ type: "set_draft", language: draft, text: event.target.value })
            }
          />
          {run.drafts[draft].trim() !== "" && <CopyButton text={run.drafts[draft]} />}
        </div>
      )}
      {draft !== null && <p className="ad-label">{t("paste.base")}</p>}
      {paste &&
        PASTE_KEYS.map((key) => (
          <div key={key} className="ad-card ad-stack-s">
            <div className="ad-row-between">
              <p className="ad-label">{t(`paste.${key}`)}</p>
              <CopyButton text={paste[key]} />
            </div>
            <p>{paste[key]}</p>
          </div>
        ))}
    </>
  );
}

/** « Plan de test » : le budget par jour, trois créas au plus, la durée et le total. */
function PlanTab({ run, dispatch }: ScreenProps) {
  const t = useT();
  const otherId = useId();
  const ads = TN_MARKET.ads;
  const choices = budgetChoices(ads);
  const plan = testPlan(run, ads);
  // Le montant libre garde sa propre saisie, pour ne pas s'effacer en cours de frappe.
  const [other, setOther] = useState(
    choices.includes(run.budgetUsdPerDay) ? "" : String(run.budgetUsdPerDay).replace(".", ","),
  );
  if (!plan) return null;

  const range = (min: string, max: string): string =>
    min === max ? min : t("plan.range", { min, max });

  return (
    <>
      <div className="ad-card ad-stack-s">
        <p className="ad-field-label">{t("plan.budget")}</p>
        <div className="ad-chips is-even" role="group" aria-label={t("plan.budget")}>
          {choices.map((amount) => (
            <button
              key={amount}
              type="button"
              className="ad-chip"
              aria-pressed={other === "" && run.budgetUsdPerDay === amount}
              onClick={() => {
                setOther("");
                dispatch({ type: "set_budget", usdPerDay: amount });
              }}
            >
              {formatUsd(amount)}
            </button>
          ))}
        </div>
        <label htmlFor={otherId} className="ad-small">
          {t("plan.other")}
        </label>
        <input
          id={otherId}
          className="ad-input"
          inputMode="decimal"
          value={other}
          onChange={(event) => {
            setOther(event.target.value);
            const value = parseAmount(event.target.value);
            if (value !== null) dispatch({ type: "set_budget", usdPerDay: value });
          }}
        />
        <p className="ad-row-between">
          <span>
            {t("plan.total", {
              days: range(String(plan.days.min), String(plan.days.max)),
              total: range(formatUsd(plan.totalUsd.min), formatUsd(plan.totalUsd.max)),
            })}
          </span>
          <Badge tone="warn">{t("status.hypothesis")}</Badge>
        </p>
        {plan.series > 1 && (
          <p className="ad-small">
            {t(plan.parallel === 1 ? "plan.seriesOne" : "plan.seriesMany", {
              parallel: plan.parallel,
              series: plan.series,
              days: range(String(plan.daysPerSeries.min), String(plan.daysPerSeries.max)),
            })}
          </p>
        )}
        <p className="ad-small">{t("plan.limit", { max: plan.maxDays })}</p>
        {plan.underfunded && (
          <p className="ad-error" role="alert">
            {t("plan.underfunded")}
          </p>
        )}
      </div>

      {plan.creatives.map((creative, index) => (
        <div key={creative.role} className="ad-card ad-stack-s">
          <div className="ad-row-between">
            <span>
              <strong>
                {t("plan.creative", { index: index + 1, angle: creative.angle.name })}
              </strong>
              <span className="ad-small">
                {plan.series > 1 && `${t("plan.seriesTag", { index: creative.series })} · `}
                {t(`roleNote.${creative.role}`)}
              </span>
            </span>
            <span className="ad-plan-side">
              <Badge tone={ROLE_TONE[creative.role]}>{t(`role.${creative.role}`)}</Badge>
              <strong>{t("plan.perDay", { amount: formatUsd(creative.usdPerDay) })}</strong>
            </span>
          </div>
          {creative.proofFirst !== null && (
            <p className="ad-note is-warn">
              {t("plan.proofFirst", { proof: creative.proofFirst })}
            </p>
          )}
        </div>
      ))}

      <p className="ad-small">{t("plan.rule")}</p>
      <p className="ad-small">
        {t("plan.source", { source: plan.sources.map((source) => source.ref).join(", ") })}
      </p>
    </>
  );
}

/** Étape 4 : trois onglets, pas dix sections. */
export function AdsScreen(props: ScreenProps) {
  const { run, dispatch } = props;
  const t = useT();
  const [tab, setTab] = useState<Tab>("film");
  const brief = adBriefText(run);

  return (
    <div className="ad-stack">
      <div>
        <Kicker>{t("ads.kicker")}</Kicker>
        <h1 className="ad-title">{t("ads.title")}</h1>
      </div>

      <div className="ad-stack-s" role="group" aria-label={t("ads.language")}>
        <p className="ad-field-label is-mute">{t("ads.language")}</p>
        <div className="ad-chips is-even">
          {AD_LANGUAGES.map((language) => (
            <button
              key={language}
              type="button"
              className="ad-chip"
              aria-pressed={run.adLanguage === language}
              onClick={() => dispatch({ type: "set_ad_language", language })}
            >
              {t(`adLanguage.${language}`)}
            </button>
          ))}
        </div>
      </div>
      {run.adLanguage !== "fr" && (
        <p className="ad-note">
          {t("ads.notGenerated", { language: t(`adLanguage.${run.adLanguage}`) })}
        </p>
      )}

      <div className="ad-tabs" role="tablist" aria-label={t("ads.tabs")}>
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
          >
            {t(`ads.tab.${item}`)}
          </button>
        ))}
      </div>

      <div className="ad-stack" role="tabpanel" aria-label={t(`ads.tab.${tab}`)}>
        {tab === "film" && <FilmTab {...props} />}
        {tab === "paste" && <PasteTab {...props} />}
        {tab === "plan" && <PlanTab {...props} />}
      </div>

      <details className="ad-more">
        <summary>{t("more.title")}</summary>
        <div className="ad-stack-s">
          <CopyButton text={brief} label={t("more.copyAll")} className="ad-ghost" />
          <a
            className="ad-ghost"
            href={`https://wa.me/?text=${encodeURIComponent(brief)}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            {t("more.whatsapp")}
          </a>
        </div>
      </details>
    </div>
  );
}
