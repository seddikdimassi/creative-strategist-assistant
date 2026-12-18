import {
  AD_OBJECTIVES,
  CATEGORIES,
  DEMO_SERUM,
  demoProduct,
  pageReading,
  priceText,
  productOpinion,
} from "@jalgha/core";
import { useId, useRef, useState, type FormEvent } from "react";
import { useT, type TextKey } from "../i18n.js";
import { Icon, Kicker, Opinion } from "../ui.js";
import type { ScreenProps } from "./types.js";

const TILES = [
  { id: "seen", label: "product.seen", title: "product.seenTitle" },
  { id: "toProve", label: "product.toProve", title: "product.toProveTitle" },
  { id: "missing", label: "product.missing", title: "product.missingTitle" },
] as const satisfies readonly { id: string; label: TextKey; title: TextKey }[];

/** Un lien ressemble à « boutique.tn/produit » ou « https://… ». */
const looksLikeLink = (text: string): boolean =>
  /^(?:https?:\/\/)?[^\s/]+\.[a-z]{2,}(?:\/\S*)?$/i.test(text);

/** Étape 1 : le lien de la page d'abord ; la photo et la catégorie en second. */
export function ProductScreen({ run, dispatch }: ScreenProps) {
  const t = useT();
  const linkId = useId();
  const photo = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState(run.entry?.kind === "link" ? run.entry.label : "");
  const [error, setError] = useState(false);
  const [categories, setCategories] = useState(false);
  const [tile, setTile] = useState<(typeof TILES)[number]["id"]>("toProve");

  const product = demoProduct(run.productId);
  const reading = pageReading(product);
  const open = TILES.find((item) => item.id === tile) ?? TILES[1];

  function read(value: string) {
    const label = value.trim();
    if (!looksLikeLink(label)) {
      setError(true);
      return;
    }
    setError(false);
    setLink(label);
    dispatch({ type: "read_page", entry: { kind: "link", label } });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    read(link);
  }

  return (
    <div className="ad-stack">
      <div>
        <Kicker>{t("product.kicker")}</Kicker>
        <h1 className="ad-title">{t("product.title")}</h1>
      </div>

      <form className="ad-card ad-stack-s" onSubmit={onSubmit} noValidate>
        <label htmlFor={linkId} className="ad-field-label">
          {t("product.link")}
        </label>
        <input
          id={linkId}
          className="ad-input"
          type="url"
          inputMode="url"
          autoComplete="url"
          placeholder={t("product.linkPlaceholder")}
          value={link}
          aria-invalid={error}
          onChange={(event) => setLink(event.target.value)}
        />
        {error && (
          <p className="ad-error" role="alert">
            {t("product.linkError")}
          </p>
        )}
        <button type="submit" className="ad-dark">
          {run.pageRead ? t("product.reread") : t("product.read")}
        </button>
        <div className="ad-grid-2">
          <button type="button" className="ad-ghost" onClick={() => photo.current?.click()}>
            {t("product.photo")}
          </button>
          <button
            type="button"
            className="ad-ghost"
            aria-expanded={categories}
            onClick={() => setCategories(!categories)}
          >
            {t("product.noLink")}
          </button>
        </div>
        <input
          ref={photo}
          className="ad-hidden"
          type="file"
          accept="image/*"
          aria-label={t("product.photoLabel")}
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              dispatch({ type: "read_page", entry: { kind: "photo", label: file.name } });
            }
          }}
        />
        {categories && (
          <div className="ad-stack-s" role="group" aria-label={t("product.category")}>
            <p className="ad-field-label">{t("product.category")}</p>
            {CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                className="ad-answer"
                aria-pressed={run.entry?.kind === "category" && run.entry.label === category.label}
                onClick={() =>
                  dispatch({
                    type: "read_page",
                    entry: { kind: "category", label: category.label },
                  })
                }
              >
                {category.label}
              </button>
            ))}
          </div>
        )}
        {!run.pageRead && (
          <button type="button" className="ad-text-btn" onClick={() => read(DEMO_SERUM.url)}>
            {t("product.example")}
          </button>
        )}
        <p className="ad-small">{t("product.demo")}</p>
      </form>

      {run.pageRead && (
        <>
          <div className="ad-card ad-product">
            <span className="ad-product-img">{Icon.bottle}</span>
            <span>
              <strong>
                {product.shortName} · {product.format} · {priceText(product)}
              </strong>
              <span className="ad-small">
                {reading.seen[0]} · {product.availability.toLowerCase()}
              </span>
            </span>
          </div>

          <Opinion>{productOpinion(product)}</Opinion>

          <div className="ad-tiles" role="tablist" aria-label={t("product.readings")}>
            {TILES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className={`ad-tile is-${item.id}`}
                aria-selected={tile === item.id}
                onClick={() => setTile(item.id)}
              >
                <span className="ad-tile-count">{reading[item.id].length}</span>
                <span>{t(item.label)}</span>
              </button>
            ))}
          </div>
          <div className="ad-card" role="tabpanel" aria-label={t(open.title)}>
            <p className="ad-card-title">{t(open.title)}</p>
            <ul className="ad-dots">
              {reading[open.id].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="ad-stack-s" role="group" aria-label={t("product.objective")}>
            <p className="ad-field-label">{t("product.objective")}</p>
            <div className="ad-chips">
              {AD_OBJECTIVES.map((objective) => (
                <button
                  key={objective}
                  type="button"
                  className="ad-chip"
                  aria-pressed={run.objective === objective}
                  onClick={() => dispatch({ type: "set_objective", objective })}
                >
                  {t(`objective.${objective}`)}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
