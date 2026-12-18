import {
  CATEGORIES,
  CHALLENGE_LABELS,
  CHALLENGE_LEVELS,
  CHALLENGE_NOTES,
  DEMO_SERUM,
  MODE_LABELS,
  MODE_NOTES,
  STRATEGIST_MODES,
  priceText,
  type CategoryId,
  type ChallengeLevel,
  type EntryKind,
  type ProductEntry,
  type StrategistMode,
} from "@jalgha/core";
import { useEffect, useState, type FormEvent } from "react";
import { HOME_HREF } from "./CreativeHome.js";
import { Choice } from "./ui.js";

const ENTRIES: readonly {
  readonly id: EntryKind;
  readonly title: string;
  readonly hint: string;
}[] = [
  {
    id: "image",
    title: "Importer une image",
    hint: "Photo du produit, packaging, capture d'écran ou publicité concurrente.",
  },
  {
    id: "link",
    title: "Coller un lien",
    hint: "Page produit, boutique, landing page ou publicité accessible.",
  },
  {
    id: "category",
    title: "Choisir une catégorie",
    hint: "Pour commencer sans page ni image.",
  },
];

function validLink(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export interface StartChoice {
  readonly entry: ProductEntry;
  readonly mode: StrategistMode;
  readonly challenge: ChallengeLevel;
}

/** Start Creative : trois façons d'entrer, deux réglages, un bouton. */
export function StartCreative({ onStart }: { readonly onStart: (choice: StartChoice) => void }) {
  const [kind, setKind] = useState<EntryKind>("link");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [mode, setMode] = useState<StrategistMode>("classic");
  const [challenge, setChallenge] = useState<ChallengeLevel>("direct");
  const [error, setError] = useState<string | null>(null);

  // L'image ne quitte pas le navigateur : on en montre seulement un aperçu.
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kind === "image") {
      if (!file) return setError("Choisis une image.");
      return onStart({
        entry: { kind, label: file.name, category: "cosmetics" },
        mode,
        challenge,
      });
    }
    if (kind === "link") {
      if (!validLink(link)) return setError("Colle un lien complet, qui commence par https://");
      return onStart({
        entry: { kind, label: link.trim(), category: "cosmetics" },
        mode,
        challenge,
      });
    }
    const chosen = CATEGORIES.find((item) => item.id === category);
    if (!chosen) return setError("Choisis une catégorie.");
    onStart({ entry: { kind, label: chosen.label, category: chosen.id }, mode, challenge });
  }

  const pick = (next: EntryKind) => {
    setKind(next);
    setError(null);
  };

  return (
    <div className="cs cs-start">
      <a className="cs-back" href={HOME_HREF}>
        ← Mes Creative Runs
      </a>
      <header className="cs-step-head">
        <p className="cs-eyebrow">Start Creative</p>
        <h1>Par quoi veux-tu commencer ?</h1>
        <p className="cs-lede">Donne-moi ton produit, de la façon la plus simple pour toi.</p>
      </header>

      <form className="cs-form" onSubmit={onSubmit} noValidate>
        <div className="cs-entries" role="radiogroup" aria-label="Façon de commencer">
          {ENTRIES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={kind === entry.id}
              className="cs-entry"
              onClick={() => pick(entry.id)}
            >
              <strong>{entry.title}</strong>
              <span>{entry.hint}</span>
            </button>
          ))}
        </div>

        <div className="cs-card cs-entry-input">
          {kind === "image" && (
            <>
              <label htmlFor="cs-image">Ton image</label>
              <input
                id="cs-image"
                type="file"
                accept="image/*"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setError(null);
                }}
              />
              {file && (
                <p className="cs-file">
                  {preview && <img src={preview} alt="" />}
                  <span>{file.name}</span>
                </p>
              )}
              <p className="cs-hint">L'image reste dans ton navigateur : elle n'est pas envoyée.</p>
            </>
          )}
          {kind === "link" && (
            <>
              <label htmlFor="cs-link">Le lien de ta page</label>
              <input
                id="cs-link"
                type="url"
                inputMode="url"
                placeholder="https://"
                value={link}
                onChange={(event) => {
                  setLink(event.target.value);
                  setError(null);
                }}
              />
              <button
                type="button"
                className="cs-btn cs-btn-quiet"
                onClick={() => {
                  setLink(DEMO_SERUM.url);
                  setError(null);
                }}
              >
                Utiliser le lien de l'exemple
              </button>
            </>
          )}
          {kind === "category" && (
            <Choice
              label="Ta catégorie"
              value={category}
              options={CATEGORIES.map((item) => ({ id: item.id, label: item.label }))}
              onChange={(value) => {
                setCategory(value);
                setError(null);
              }}
            />
          )}
          <p className="cs-hint cs-proto">
            Prototype : quelle que soit l'entrée, l'exemple chargé est {DEMO_SERUM.shortName} de
            Nour, produit fictif ({DEMO_SERUM.kind}, {DEMO_SERUM.format}, {priceText(DEMO_SERUM)}).
            L'image et le lien ne sont pas encore analysés.
          </p>
        </div>

        <div className="cs-card cs-settings">
          <Choice
            label="Ton strategist"
            value={mode}
            options={STRATEGIST_MODES.map((id) => ({
              id,
              label: MODE_LABELS[id],
              hint: MODE_NOTES[id],
            }))}
            onChange={setMode}
          />
          <Choice
            label="Niveau de challenge"
            value={challenge}
            options={CHALLENGE_LEVELS.map((id) => ({
              id,
              label: CHALLENGE_LABELS[id],
              hint: CHALLENGE_NOTES[id],
            }))}
            onChange={setChallenge}
          />
          <p className="cs-hint">Tu pourras changer ces deux réglages à tout moment.</p>
        </div>

        {error !== null && (
          <p className="cs-error" role="alert">
            {error}
          </p>
        )}

        <div className="cs-actions">
          <button type="submit" className="cs-btn cs-btn-primary cs-btn-large">
            Start Creative
          </button>
        </div>
      </form>
    </div>
  );
}
