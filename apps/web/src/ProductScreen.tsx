import { TN_MARKET, type ProductBrief } from "@jalgha/core";
import { useCallback, useEffect, useState } from "react";
import { api, type ProductDetail } from "./api.js";
import { Discovery } from "./Discovery.js";
import { ExtractionView } from "./ExtractionView.js";
import { PortfolioSection } from "./PortfolioSection.js";

/** Un écran par étape : le client voit toujours où il en est. */
type Step = "product" | "brief" | "creative";

const STEPS: readonly { readonly id: Step; readonly label: string }[] = [
  { id: "product", label: "1. Produit" },
  { id: "brief", label: "2. Brief" },
  { id: "creative", label: "3. Briefs créatifs" },
];

/** Un seul marché actif pendant le test : la Tunisie. Un nouveau pays = un nouveau pack. */
const MARKET = TN_MARKET;

/** Où reprendre : là où le client s'est arrêté. */
export function initialStep(brief: ProductBrief, hasPortfolio: boolean): Step {
  if (hasPortfolio) return "creative";
  return brief.version > 1 ? "brief" : "product";
}

export function ProductScreen(props: { readonly id: string; readonly onBack: () => void }) {
  const { id, onBack } = props;
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [hasPortfolio, setHasPortfolio] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([api.getProduct(id), api.getPortfolio(id)]).then(([loaded, portfolio]) => {
      if (!active) return;
      if (!loaded.ok) {
        setError(loaded.message);
        return;
      }
      const exists = portfolio.ok && portfolio.data.portfolio !== null;
      setProduct(loaded.data.product);
      setHasPortfolio(exists);
      setStep(initialStep(loaded.data.product.brief, exists));
    });
    return () => {
      active = false;
    };
  }, [id]);

  /** Relit le brief : une génération le confirme côté serveur, sans étape à part. */
  const refreshBrief = useCallback(async () => {
    const result = await api.getProduct(id);
    if (result.ok) setProduct(result.data.product);
  }, [id]);

  async function onGenerate(): Promise<string | null> {
    const result = await api.generatePortfolio(id, crypto.randomUUID());
    await refreshBrief();
    if (!result.ok) return result.message;
    setHasPortfolio(true);
    setStep("creative");
    return null;
  }

  async function onDelete() {
    if (!window.confirm("Supprimer ce produit et toutes les versions de son brief ?")) return;
    setDeleting(true);
    const result = await api.deleteProduct(id);
    setDeleting(false);
    if (result.ok) onBack();
    else setError(result.message);
  }

  const onBrief = (brief: ProductBrief) =>
    setProduct((current) => (current ? { ...current, brief } : current));

  return (
    <>
      <div className="actions toolbar">
        <button type="button" className="link" onClick={onBack}>
          ← Mes travaux
        </button>
      </div>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {product === null && error === null && <p className="muted">Chargement…</p>}
      {product && step && (
        <section className="result">
          <nav aria-label="Étapes">
            <ol className="steps">
              {STEPS.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={step === item.id ? "step" : undefined}
                    // Les briefs créatifs n'existent qu'après une première génération.
                    disabled={item.id === "creative" && !hasPortfolio}
                    onClick={() => setStep(item.id)}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          {step === "product" && (
            <>
              <ExtractionView extraction={product.extraction} />
              <div className="actions">
                <button type="button" onClick={() => setStep("brief")}>
                  {product.brief.version > 1 ? "Continuer le brief →" : "Préparer le brief →"}
                </button>
              </div>
            </>
          )}

          {step === "brief" && (
            <Discovery
              productId={product.id}
              brief={product.brief}
              onBrief={onBrief}
              market={MARKET}
              hasPortfolio={hasPortfolio}
              onGenerate={onGenerate}
              onShowCreative={() => setStep("creative")}
            />
          )}

          {step === "creative" && (
            <PortfolioSection
              productId={product.id}
              briefKey={`${product.brief.version}:${product.brief.state}`}
              onEditBrief={() => setStep("brief")}
              onGenerated={() => void refreshBrief()}
            />
          )}

          {/* Action rare et destructrice : en bas de page, loin du retour. */}
          <div className="actions danger-zone">
            <button type="button" className="link danger" onClick={onDelete} disabled={deleting}>
              Supprimer ce produit
            </button>
          </div>
        </section>
      )}
    </>
  );
}
