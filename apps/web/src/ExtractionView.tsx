import type { ExtractedField, PriceValue, ProductExtraction } from "@jalgha/core";
import type { ReactNode } from "react";

export const STATUS_LABELS: Readonly<Record<string, string>> = {
  fact: "Affiché par la page",
  claim: "Affirmation de la marque",
  inference: "Déduction",
  hypothesis: "Hypothèse",
  unknown: "Inconnu",
};

const METHOD_LABELS: Readonly<Record<string, string>> = {
  "json-ld": "données structurées",
  "embedded-json": "données de la boutique",
  meta: "balises de la page",
  html: "titre de la page",
  none: "",
};

const AVAILABILITY_LABELS: Readonly<Record<string, string>> = {
  InStock: "En stock",
  OutOfStock: "Rupture de stock",
  PreOrder: "Précommande",
  SoldOut: "Épuisé",
};

function formatPrice(price: PriceValue): string {
  return price.currency ? `${price.raw} ${price.currency}` : price.raw;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

function Row(props: {
  readonly label: string;
  readonly field: ExtractedField<unknown>;
  readonly children: ReactNode;
}) {
  const { label, field, children } = props;
  // La méthode et la confiance restent consultables (survol), sans encombrer chaque ligne.
  const detail = `Lu dans : ${METHOD_LABELS[field.method]} · confiance ${Math.round(field.confidence * 100)} %`;
  return (
    <tr>
      <th scope="row">{label}</th>
      <td dir="auto">{children}</td>
      <td>
        <span className={`badge badge-${field.status}`}>{STATUS_LABELS[field.status]}</span>{" "}
        <span className="info" title={detail} aria-label={detail} role="img">
          ⓘ
        </span>
      </td>
    </tr>
  );
}

export function ExtractionView({ extraction }: { readonly extraction: ProductExtraction }) {
  const { name, brand, description, price, compareAtPrice, availability, sku } = extraction;
  const { images, variants, faq, benefits, delivery } = extraction;
  const cover = images.value[0];

  return (
    <section className="result" aria-live="polite">
      <div className="card summary">
        {cover ? <img src={cover} alt="" referrerPolicy="no-referrer" /> : null}
        <div>
          <h2 dir="auto">{name.value ?? "Produit sans nom détecté"}</h2>
          {brand.value ? <p className="muted">{brand.value}</p> : null}
          {price.value ? (
            <p className="price">
              {formatPrice(price.value)}
              {compareAtPrice.value ? <s>{formatPrice(compareAtPrice.value)}</s> : null}
            </p>
          ) : null}
          {availability.value !== null && (
            <p className="muted">{AVAILABILITY_LABELS[availability.value] ?? availability.value}</p>
          )}
          <p className="muted source">
            Source : <a href={extraction.url}>{extraction.url}</a> · lue le{" "}
            {formatDate(extraction.observedAt)}
          </p>
        </div>
      </div>

      {/* Le détail de la lecture reste consultable, replié : il n'aide pas à avancer. */}
      <details className="card page-detail">
        <summary>Tout ce que la page affiche</summary>
        <table>
          <tbody>
            {name.value !== null && (
              <Row label="Nom" field={name}>
                {name.value}
              </Row>
            )}
            {brand.value !== null && (
              <Row label="Marque" field={brand}>
                {brand.value}
              </Row>
            )}
            {price.value !== null && (
              <Row label="Prix" field={price}>
                {formatPrice(price.value)}
              </Row>
            )}
            {compareAtPrice.value !== null && (
              <Row label="Prix barré" field={compareAtPrice}>
                {formatPrice(compareAtPrice.value)}
              </Row>
            )}
            {delivery.value !== null && (
              <Row label="Livraison" field={delivery}>
                {delivery.value}
              </Row>
            )}
            {availability.value !== null && (
              <Row label="Disponibilité" field={availability}>
                {AVAILABILITY_LABELS[availability.value] ?? availability.value}
              </Row>
            )}
            {sku.value !== null && (
              <Row label="Référence" field={sku}>
                {sku.value}
              </Row>
            )}
            {variants.value.length > 0 && (
              <Row label="Variantes" field={variants}>
                <ul>
                  {variants.value.map((variant, index) => (
                    <li key={index}>
                      {variant.name ?? variant.sku ?? `Variante ${index + 1}`}
                      {variant.price ? ` — ${formatPrice(variant.price)}` : ""}
                    </li>
                  ))}
                </ul>
              </Row>
            )}
            {benefits.value !== null && (
              <Row label="Bénéfices" field={benefits}>
                {benefits.value}
              </Row>
            )}
            {description.value !== null && (
              <Row label="Description" field={description}>
                {description.value}
              </Row>
            )}
            {faq.value.length > 0 && (
              <Row label="FAQ" field={faq}>
                <ul>
                  {faq.value.map((item, index) => (
                    <li key={index}>
                      <strong>{item.question}</strong> {item.answer}
                    </li>
                  ))}
                </ul>
              </Row>
            )}
            {images.value.length > 0 && (
              <Row label="Images" field={images}>
                <div className="thumbs">
                  {images.value.map((src) => (
                    <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ))}
                </div>
              </Row>
            )}
          </tbody>
        </table>
      </details>
    </section>
  );
}
