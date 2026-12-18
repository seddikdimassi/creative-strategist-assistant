import {
  capLines,
  duelOpinion,
  duelSides,
  offerPrice,
  terrainOptions,
  type CapEditKey,
  type CapKey,
  type OfferTextKey,
} from "@jalgha/core";
import { useId, useState, type FormEvent } from "react";
import { useT, type TextKey } from "../i18n.js";
import { Badge, Kicker, Opinion, type Tone } from "../ui.js";
import type { ScreenProps } from "./types.js";

/** Vert quand c'est facile ou peu risqué, rouge quand c'est élevé, ambre entre les deux. */
function levelTone(level: string): Tone {
  if (level === "Facile" || level === "Faible") return "ok";
  return level.startsWith("Élev") ? "danger" : "warn";
}

/** Écran A : le terrain. Trois cartes au plus, une seule conseillée. */
export function TerrainScreen({ run, dispatch }: ScreenProps) {
  const t = useT();
  return (
    <div className="ad-stack">
      <div>
        <Kicker>{t("angle.kicker")}</Kicker>
        <h1 className="ad-title">{t("terrain.title")}</h1>
        <p className="ad-lede">{t("terrain.lede")}</p>
      </div>
      {run.round > 1 && <p className="ad-note">{t("terrain.round", { round: run.round })}</p>}
      {terrainOptions(run).map(({ battlefield, recommended }) => (
        <button
          key={battlefield.id}
          type="button"
          className="ad-card ad-pick"
          aria-pressed={run.terrainId === battlefield.id}
          onClick={() => dispatch({ type: "choose_terrain", id: battlefield.id })}
        >
          {recommended && <Badge tone="accent">{t("terrain.recommended")}</Badge>}
          <span className="ad-quote">« {battlefield.title} »</span>
          <span className="ad-badges">
            <Badge tone={levelTone(battlefield.difficulty)}>
              {t("terrain.production", { level: battlefield.difficulty })}
            </Badge>
            <Badge tone={levelTone(battlefield.claimRisk)}>
              {t("terrain.risk", { level: battlefield.claimRisk })}
            </Badge>
          </span>
          <span className="ad-why">{battlefield.interest}</span>
        </button>
      ))}
    </div>
  );
}

/** Écran B : deux angles face à face, le hook en grand. */
export function DuelScreen({ run, dispatch }: ScreenProps) {
  const t = useT();
  const opinion = duelOpinion(run);
  return (
    <div className="ad-stack">
      <div>
        <Kicker>{t("angle.kicker")}</Kicker>
        <h1 className="ad-title">{t("duel.title")}</h1>
      </div>
      {duelSides(run).map(({ angle, hook, ready }) => {
        const picked = run.angleId === angle.id;
        return (
          <article key={angle.id} className={`ad-card ad-duel${picked ? " is-picked" : ""}`}>
            <div className="ad-row-between">
              <h2 className="ad-duel-name">{angle.name}</h2>
              <Badge tone={ready ? "ok" : "warn"}>
                {ready ? t("duel.ready") : t("duel.needsProof")}
              </Badge>
            </div>
            <blockquote className="ad-hook">« {hook} »</blockquote>
            <p className="ad-facts">
              <strong>{t("duel.promises")}</strong> {angle.promise[0]}
              <br />
              <strong>{t("duel.proof")}</strong> {angle.proofNeeded}
            </p>
            <button
              type="button"
              className="ad-outline"
              aria-pressed={picked}
              onClick={() => dispatch({ type: "choose_angle", id: angle.id })}
            >
              {picked ? t("duel.picked") : t("duel.pick")}
            </button>
          </article>
        );
      })}
      {opinion.text !== "" && <Opinion>{opinion.text}</Opinion>}
    </div>
  );
}

const CAP_LABEL: Readonly<Record<CapKey, TextKey>> = {
  audience: "cap.audience",
  terrain: "cap.terrain",
  angle: "cap.angle",
  promise: "cap.promise",
  forbidden: "cap.forbidden",
};

/** Une ligne qu'on réécrit sur place : le texte, puis « Modifier » qui ouvre un champ. */
function EditableRow(props: {
  readonly label: string;
  readonly text: string;
  /** Texte de départ du champ (vide pour un ajout). */
  readonly initial: string;
  readonly action: string;
  readonly fieldLabel: string;
  readonly onSave: (value: string) => void;
}) {
  const { label, text, initial, action, fieldLabel, onSave } = props;
  const t = useT();
  const fieldId = useId();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initial);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    onSave(value);
    setEditing(false);
  }

  return (
    <li className="ad-cap-row">
      <span className="ad-cap-label">{label}</span>
      {editing ? (
        <form className="ad-cap-edit" onSubmit={onSubmit}>
          <label htmlFor={fieldId} className="ad-visually-hidden">
            {fieldLabel}
          </label>
          <textarea
            id={fieldId}
            className="ad-input ad-textarea"
            rows={2}
            maxLength={240}
            value={value}
            autoFocus
            onChange={(event) => setValue(event.target.value)}
          />
          <span className="ad-cap-actions">
            <button type="submit" className="ad-pill is-on">
              {t("save")}
            </button>
            <button type="button" className="ad-pill" onClick={() => setEditing(false)}>
              {t("cancel")}
            </button>
          </span>
        </form>
      ) : (
        <>
          <span className="ad-cap-text">{text}</span>
          <button
            type="button"
            className="ad-text-btn"
            aria-label={`${action} : ${label}`}
            onClick={() => {
              setValue(initial);
              setEditing(true);
            }}
          >
            {action}
          </button>
        </>
      )}
    </li>
  );
}

const OFFER_LABEL: Readonly<Record<OfferTextKey, TextKey>> = {
  delivery: "offer.delivery",
  guarantee: "offer.guarantee",
};

/** Écran C : le cap en cinq lignes, puis l'offre. */
export function CapScreen({ run, dispatch }: ScreenProps) {
  const t = useT();
  const lines = capLines(run) ?? [];
  const edit = (key: CapEditKey) => (value: string) => dispatch({ type: "edit_cap", key, value });

  return (
    <div className="ad-stack">
      <div>
        <Kicker>{t("angle.kicker")}</Kicker>
        <h1 className="ad-title">{t("cap.title")}</h1>
        <p className="ad-lede">{t("cap.lede")}</p>
      </div>

      <ul className="ad-card ad-cap" aria-label={t("cap.title")}>
        {lines.map((line) => {
          const label = t(CAP_LABEL[line.key]);
          if (line.key === "terrain" || line.key === "angle") {
            const screen = line.key === "terrain" ? "terrain" : "duel";
            return (
              <li key={line.key} className="ad-cap-row">
                <span className="ad-cap-label">{label}</span>
                <span className="ad-cap-text">{line.text}</span>
                <button
                  type="button"
                  className="ad-text-btn"
                  aria-label={`${t("change")} : ${label}`}
                  onClick={() => dispatch({ type: "open", screen })}
                >
                  {t("change")}
                </button>
              </li>
            );
          }
          const adding = line.key === "forbidden";
          return (
            <EditableRow
              key={line.key}
              label={label}
              text={line.text}
              initial={adding ? (run.capEdits.forbidden ?? "") : line.text}
              action={adding ? t("add") : t("edit")}
              fieldLabel={adding ? t("cap.forbiddenAdd") : label}
              onSave={edit(line.key)}
            />
          );
        })}
      </ul>
      {run.refusedPromise !== null && (
        <p className="ad-error" role="alert">
          {t("cap.refused", { match: run.refusedPromise })}
        </p>
      )}

      <div className="ad-card">
        <p className="ad-label">{t("offer.title")}</p>
        <ul className="ad-cap">
          <li className="ad-cap-row">
            <span className="ad-cap-label">{t("offer.price")}</span>
            <span className="ad-cap-text">{offerPrice(run)}</span>
            <Badge tone="outline">{t("status.observed")}</Badge>
          </li>
          <li className="ad-cap-row">
            <span className="ad-cap-label">{t("offer.cod")}</span>
            <span className="ad-chips" role="group" aria-label={t("offer.cod")}>
              {([true, false] as const).map((cod) => (
                <button
                  key={String(cod)}
                  type="button"
                  className="ad-chip is-small"
                  aria-pressed={run.offer.cod === cod}
                  onClick={() => dispatch({ type: "set_cod", cod })}
                >
                  {cod ? t("yes") : t("no")}
                </button>
              ))}
            </span>
          </li>
          {(["delivery", "guarantee"] as const).map((key) => (
            <EditableRow
              key={key}
              label={t(OFFER_LABEL[key])}
              text={run.offer[key] === "" ? t("notKnown") : run.offer[key]}
              initial={run.offer[key]}
              action={run.offer[key] === "" ? t("specify") : t("edit")}
              fieldLabel={t(OFFER_LABEL[key])}
              onSave={(value) => dispatch({ type: "set_offer_text", key, value })}
            />
          ))}
        </ul>
        <p className="ad-small">{t("offer.lede")}</p>
      </div>
    </div>
  );
}
