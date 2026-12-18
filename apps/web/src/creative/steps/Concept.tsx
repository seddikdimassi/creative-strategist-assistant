import {
  AUDACITY_LABELS,
  DURATIONS,
  HOOK_TONES,
  LANGUAGES,
  NORTH_STAR_KEYS,
  NORTH_STAR_LABELS,
  TONE_LABELS,
  angle as findAngle,
  bolderAngle,
  deriveNorthStar,
  mainSpec,
  scriptBeats,
  type Duration,
  type HookTone,
  type Language,
  type NorthStarKey,
} from "@jalgha/core";
import { useState } from "react";
import { AssistantNote, Choice, StatusBadge } from "../ui.js";
import type { StepProps } from "./types.js";

const LANGUAGE_CHOICES: Readonly<Record<Language, string>> = {
  fr: "En français",
  derja: "En Derja",
  ar: "En arabe",
};

const TONE_TWEAKS: readonly { readonly tone: HookTone; readonly label: string }[] = [
  { tone: "simple", label: "Plus simple" },
  { tone: "direct", label: "Plus direct" },
  { tone: "funny", label: "Plus drôle" },
  { tone: "premium", label: "Plus premium" },
];

/** Concept Builder : le Creative North Star d'abord, puis le concept qui en découle. */
export function ConceptStep({ run, dispatch }: StepProps) {
  const star = deriveNorthStar(run);
  const picked = findAngle(run.angleId);
  const spec = mainSpec(run);
  const { concept } = run;
  const [editing, setEditing] = useState<NorthStarKey | null>(null);
  const [draft, setDraft] = useState("");
  const [hookDraft, setHookDraft] = useState<string | null>(null);
  const [askedBolder, setAskedBolder] = useState(false);

  if (!star || !picked || !spec || !concept) {
    return <p className="cs-muted">Choisis d'abord un angle dans la Creative Battle.</p>;
  }
  const bolder = bolderAngle(picked);

  return (
    <>
      <section className="cs-card cs-star" aria-labelledby="cs-star-title">
        <p className="cs-eyebrow">Creative North Star</p>
        <h2 id="cs-star-title">{picked.name}</h2>
        <p className="cs-hint">
          C'est le cap de toutes tes créas. Il ne change que si tu le décides : une régénération n'y
          touche jamais.
        </p>
        <dl className="cs-star-fields">
          {NORTH_STAR_KEYS.map((key) => {
            const edited = run.northStarEdits[key] !== undefined;
            return (
              <div key={key}>
                <dt>
                  {NORTH_STAR_LABELS[key]}
                  {edited && <span className="cs-tag">Modifié par toi</span>}
                </dt>
                {editing === key ? (
                  <dd>
                    <label htmlFor={`cs-star-${key}`} className="cs-visually-hidden">
                      {NORTH_STAR_LABELS[key]}
                    </label>
                    <textarea
                      id={`cs-star-${key}`}
                      dir="auto"
                      rows={key === "avoid" ? 6 : 2}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                    />
                    <span className="cs-actions">
                      <button
                        type="button"
                        className="cs-btn cs-btn-secondary"
                        onClick={() => {
                          dispatch({ type: "edit_north_star", key, value: draft });
                          setEditing(null);
                        }}
                      >
                        Enregistrer
                      </button>
                      <button
                        type="button"
                        className="cs-btn cs-btn-quiet"
                        onClick={() => setEditing(null)}
                      >
                        Annuler
                      </button>
                      {edited && (
                        <button
                          type="button"
                          className="cs-btn cs-btn-quiet"
                          onClick={() => {
                            dispatch({ type: "edit_north_star", key, value: "" });
                            setEditing(null);
                          }}
                        >
                          Revenir à la proposition
                        </button>
                      )}
                    </span>
                  </dd>
                ) : (
                  <dd>
                    {key === "avoid" ? (
                      <ul className="cs-list">
                        {star.avoid.split("\n").map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <span dir="auto">{star[key]}</span>
                    )}
                    <button
                      type="button"
                      className="cs-btn cs-btn-quiet"
                      aria-label={`Modifier : ${NORTH_STAR_LABELS[key]}`}
                      onClick={() => {
                        setEditing(key);
                        setDraft(star[key]);
                      }}
                    >
                      Modifier
                    </button>
                  </dd>
                )}
              </div>
            );
          })}
        </dl>
      </section>

      <h2 className="cs-section-title">Ton concept</h2>
      <div className="cs-grid">
        <section className="cs-card">
          <h3>Concept</h3>
          <p>{picked.strategy}</p>
        </section>

        <section className="cs-card">
          <h3>Hook {concept.locks.hook && <span className="cs-tag">Verrouillé</span>}</h3>
          {hookDraft === null ? (
            <>
              <blockquote className="cs-hook" dir="auto">
                {concept.hook}
              </blockquote>
              <p className="cs-hint">
                Le hook, c'est la première phrase : celle qui arrête le doigt qui fait défiler.
              </p>
              <button
                type="button"
                className="cs-btn cs-btn-quiet"
                onClick={() => setHookDraft(concept.hook)}
              >
                Réécrire le hook
              </button>
            </>
          ) : (
            <>
              <label htmlFor="cs-hook" className="cs-visually-hidden">
                Ton hook
              </label>
              <textarea
                id="cs-hook"
                dir="auto"
                rows={2}
                value={hookDraft}
                onChange={(event) => setHookDraft(event.target.value)}
              />
              <span className="cs-actions">
                <button
                  type="button"
                  className="cs-btn cs-btn-secondary"
                  onClick={() => {
                    dispatch({ type: "edit_hook", text: hookDraft });
                    setHookDraft(null);
                  }}
                >
                  Enregistrer
                </button>
                <button
                  type="button"
                  className="cs-btn cs-btn-quiet"
                  onClick={() => setHookDraft(null)}
                >
                  Annuler
                </button>
              </span>
            </>
          )}
        </section>

        <section className="cs-card">
          <h3>
            Pourquoi ça peut marcher <StatusBadge status="hypothesis" />
          </h3>
          <p>{picked.why}</p>
        </section>

        <section className="cs-card">
          <h3>Ce qu'il faut filmer</h3>
          <ol className="cs-list">
            {picked.film.map((shot) => (
              <li key={shot}>{shot}</li>
            ))}
          </ol>
          <p className="cs-hint">Décor : {spec.staging}.</p>
        </section>

        <section className="cs-card">
          <h3>Ce qu'il ne faut pas promettre</h3>
          <ul className="cs-list">
            {star.avoid.split("\n").map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="cs-card">
          <h3>Version 15 s / 30 s</h3>
          <Choice<`${Duration}`>
            label="Durée"
            value={`${concept.duration}`}
            options={DURATIONS.map((duration) => ({
              id: `${duration}` as const,
              label: `${duration} secondes`,
            }))}
            onChange={(value) =>
              dispatch({ type: "set_duration", duration: value === "30" ? 30 : 15 })
            }
          />
          <ol className="cs-beats">
            {scriptBeats(spec).map((beat) => (
              <li key={beat.time}>
                <span>
                  {beat.time} · {beat.part}
                </span>
                <span dir="auto">{beat.voice}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="cs-card cs-stack" aria-label="Ajuster le concept">
        <div className="cs-choice" role="group" aria-label="Ajuster le ton">
          <span className="cs-choice-label">Ajuster</span>
          <div className="cs-chips">
            {TONE_TWEAKS.map((tweak) => (
              <button
                key={tweak.tone}
                type="button"
                className="cs-chip"
                aria-pressed={concept.tone === tweak.tone}
                onClick={() => dispatch({ type: "set_tone", tone: tweak.tone })}
              >
                {tweak.label}
              </button>
            ))}
            <button
              type="button"
              className="cs-chip"
              aria-pressed={concept.language === "derja"}
              onClick={() => dispatch({ type: "set_language", language: "derja" })}
            >
              Plus local
            </button>
            <button
              type="button"
              className="cs-chip"
              aria-pressed={askedBolder}
              onClick={() => setAskedBolder(true)}
            >
              Plus audacieux
            </button>
          </div>
          <p className="cs-hint">
            Ton actuel : {TONE_LABELS[concept.tone]} (parmi {HOOK_TONES.length}).
          </p>
        </div>

        <Choice
          label="Langue de la créa"
          value={concept.language}
          options={LANGUAGES.map((id) => ({ id, label: LANGUAGE_CHOICES[id] }))}
          onChange={(language) => dispatch({ type: "set_language", language })}
        />

        {concept.lastChanges.length > 0 && (
          <div className="cs-changes" role="status">
            <strong>Ce qui a changé</strong>
            <ul className="cs-list">
              {concept.lastChanges.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {concept.language !== "fr" && (
        <AssistantNote>
          <p>
            Une version locale s'écrit avec une personne dont c'est la langue : je n'invente aucune
            expression. Tu écriras ta version à l'étape suivante ; d'ici là, la base reste en
            français et la créa est marquée « à valider ».
          </p>
        </AssistantNote>
      )}

      {askedBolder && (
        <AssistantNote tone="challenge" title="Plus audacieux ?">
          {bolder ? (
            <>
              <p>
                Plus audacieux, c'est changer de niveau d'audace, donc d'angle. Ton North Star est
                au niveau {AUDACITY_LABELS[picked.audacity]}. L'angle suivant sur ce terrain : «{" "}
                {bolder.name} » (niveau {AUDACITY_LABELS[bolder.audacity]}). {bolder.strategy}
              </p>
              <span className="cs-actions">
                <button
                  type="button"
                  className="cs-btn cs-btn-secondary"
                  onClick={() => {
                    dispatch({ type: "pick_angle", angleId: bolder.id });
                    setAskedBolder(false);
                  }}
                >
                  Changer d'angle
                </button>
                <button
                  type="button"
                  className="cs-btn cs-btn-quiet"
                  onClick={() => setAskedBolder(false)}
                >
                  Garder mon angle
                </button>
              </span>
            </>
          ) : (
            <p>Tu es déjà sur l'angle le plus audacieux de ce terrain.</p>
          )}
        </AssistantNote>
      )}
    </>
  );
}
