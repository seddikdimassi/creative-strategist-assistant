import { demoProduct, ficheLines, priceText, type AdRun, type FicheStatus } from "@jalgha/core";
import { useEffect, useRef } from "react";
import { useT } from "./i18n.js";
import { Badge, type Tone } from "./ui.js";

const STATUS_TONE: Readonly<Record<FicheStatus, Tone>> = {
  confirmed: "accent",
  deduced: "info",
  hypothesis: "warn",
  unknown: "mute",
};

/** D'où vient une ligne de la fiche : toujours visible à côté d'elle. */
export function FicheBadge({ status }: { readonly status: FicheStatus }) {
  const t = useT();
  return <Badge tone={STATUS_TONE[status]}>{t(`status.${status}`)}</Badge>;
}

/** Panneau « Ce que j'ai compris », ouvert par le bouton « Fiche n/6 ». */
export function FicheSheet(props: {
  readonly run: AdRun;
  readonly saved: boolean;
  readonly onClose: () => void;
}) {
  const { run, saved, onClose } = props;
  const t = useT();
  const close = useRef<HTMLButtonElement>(null);
  const product = demoProduct(run.productId);

  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="ad-sheet-veil" onClick={onClose}>
      <div
        className="ad-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t("fiche.title")}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ad-row-between">
          <h2 className="ad-card-heading">{t("fiche.title")}</h2>
          <button ref={close} type="button" className="ad-text-btn" onClick={onClose}>
            {t("close")}
          </button>
        </div>
        {run.pageRead && (
          <div className="ad-row-between">
            <strong>
              {product.shortName} · {product.format} · {priceText(product)}
            </strong>
            <Badge tone="outline">{t("status.observed")}</Badge>
          </div>
        )}
        <ul className="ad-slots">
          {ficheLines(run).map((line) => (
            <li key={line.slot}>
              <span>
                <strong>{t(`slot.${line.slot}`)}</strong>
                <span>{line.text ?? t("notKnown")}</span>
              </span>
              <FicheBadge status={line.status} />
            </li>
          ))}
        </ul>
        <p className={saved ? "ad-small" : "ad-error"} role={saved ? undefined : "alert"}>
          {saved ? t("fiche.saved") : t("fiche.notSaved")}
        </p>
      </div>
    </div>
  );
}
