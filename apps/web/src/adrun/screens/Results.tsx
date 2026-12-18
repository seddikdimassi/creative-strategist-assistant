import {
  RESULT_KEYS,
  TN_MARKET,
  formatUsd,
  readCod,
  testPlan,
  type CodVerdict,
  type ResultKey,
} from "@jalgha/core";
import { useId } from "react";
import { useT, type TextKey } from "../i18n.js";
import { Kicker } from "../ui.js";
import type { ScreenProps } from "./types.js";

const FIELD_LABEL: Readonly<Record<ResultKey, TextKey>> = {
  spend: "results.spend",
  orders: "results.orders",
  confirmed: "results.confirmed",
  delivered: "results.delivered",
  margin: "results.margin",
};

const VERDICT: Readonly<Record<CodVerdict, { readonly title: TextKey; readonly text: TextKey }>> = {
  insufficient: { title: "verdict.insufficient", text: "verdict.insufficientText" },
  under: { title: "verdict.under", text: "verdict.underText" },
  around: { title: "verdict.around", text: "verdict.aroundText" },
  above: { title: "verdict.above", text: "verdict.aboveText" },
};

/** La monnaie des montants de l'outil (pack marché) : le dollar. */
const CURRENCY = TN_MARKET.ads.currency === "USD" ? "$" : TN_MARKET.ads.currency;

const percent = (share: number): string => `${Math.round(share * 100)} %`;

/** Résultats : cinq chiffres saisis à la main, lus en paiement à la livraison. Jamais de gagnant. */
export function ResultsScreen({ run, dispatch }: ScreenProps) {
  const t = useT();
  const fieldId = useId();
  const reading = readCod(run.results);
  // La durée vient du plan de test du commerçant : elle dépend de son budget et de ses créas.
  const days = testPlan(run, TN_MARKET.ads)?.days ?? TN_MARKET.ads.testDays.value;
  const empty = t("results.empty");
  const money = (value: number | null): string => (value === null ? empty : formatUsd(value));
  const verdict = VERDICT[reading.verdict];

  return (
    <div className="ad-stack">
      <div>
        <Kicker>
          {t("results.kicker", {
            days: days.min === days.max ? days.min : `${days.min} à ${days.max}`,
          })}
        </Kicker>
        <h1 className="ad-title">{t("results.title")}</h1>
        <p className="ad-lede">{t("results.lede")}</p>
      </div>

      <div className="ad-card">
        <div className="ad-fields">
          {RESULT_KEYS.map((key) => (
            <div key={key}>
              <label htmlFor={`${fieldId}-${key}`} className="ad-field-label is-mute">
                {t(FIELD_LABEL[key], { currency: CURRENCY })}
              </label>
              <input
                id={`${fieldId}-${key}`}
                className="ad-input"
                inputMode="decimal"
                value={run.results[key]}
                onChange={(event) =>
                  dispatch({ type: "set_result", key, value: event.target.value })
                }
              />
            </div>
          ))}
        </div>
        <p className="ad-small">{t("results.sameCurrency")}</p>
      </div>

      <dl className="ad-card ad-kpis">
        <div>
          <dt>{t("results.costPerOrder")}</dt>
          <dd>{money(reading.costPerOrder)}</dd>
        </div>
        <div>
          <dt>{t("results.breakEven")}</dt>
          <dd>{money(reading.breakEven)}</dd>
        </div>
        <div>
          <dt>{t("results.rates")}</dt>
          <dd>
            {reading.confirmationRate === null || reading.deliveryRate === null
              ? empty
              : `${percent(reading.confirmationRate)} · ${percent(reading.deliveryRate)}`}
          </dd>
        </div>
        <div>
          <dt>{t("results.costPerDelivered")}</dt>
          <dd>{money(reading.costPerDelivered)}</dd>
        </div>
      </dl>
      <p className="ad-small">{t("results.breakEvenHelp")}</p>

      {reading.issue !== null && (
        <p className="ad-error" role="alert">
          {t(`issue.${reading.issue}`)}
        </p>
      )}
      <div className={`ad-verdict is-${reading.verdict}`} role="status">
        <p className="ad-verdict-title">{t(verdict.title)}</p>
        <p>{t(verdict.text)}</p>
      </div>
      <p className="ad-small">{t("results.noWinner")}</p>
    </div>
  );
}
