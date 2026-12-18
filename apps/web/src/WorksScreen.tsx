import { useEffect, useState, type FormEvent } from "react";
import { api, type ProductSummary } from "./api.js";
import { formatDate } from "./ExtractionView.js";

const STATE_LABELS: Readonly<Record<string, string>> = {
  needs_clarification: "Questions en cours",
  ready_for_confirmation: "À confirmer",
  confirmed: "Brief confirmé",
  recommendations_allowed: "Brief confirmé",
};

/** « Mes travaux » : ajouter un produit par son URL et retrouver les produits de l'espace. */
export function WorksScreen({ onOpen }: { readonly onOpen: (id: string) => void }) {
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void api.listProducts().then((result) => {
      if (!active) return;
      if (result.ok) setProducts(result.data.products);
      else setLoadError(result.message);
    });
    return () => {
      active = false;
    };
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = url.trim();
    if (value === "" || busy) return;
    setBusy(true);
    setError(null);
    const result = await api.addProduct(value);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setUrl("");
    onOpen(result.data.product.id);
  }

  return (
    <>
      <div className="card">
        <h2>Nouveau produit</h2>
        <form onSubmit={onSubmit}>
          <label htmlFor="product-url">URL de la page produit</label>
          <div className="field">
            <input
              id="product-url"
              type="url"
              inputMode="url"
              required
              placeholder="https://votre-boutique.tn/product/..."
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
            <button type="submit" disabled={busy}>
              {busy ? "Lecture…" : "Lire la page"}
            </button>
          </div>
          <p className="muted hint">
            Nous lisons seulement ce que la page publique affiche, sans rien inventer.
          </p>
        </form>
        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="card">
        <h2>Mes travaux</h2>
        {loadError !== null && (
          <p className="error" role="alert">
            {loadError}
          </p>
        )}
        {products === null && loadError === null && <p className="muted">Chargement…</p>}
        {products !== null && products.length === 0 && (
          <p className="muted">Aucun produit pour l'instant. Collez l'URL d'une page produit.</p>
        )}
        {products !== null && products.length > 0 && (
          <ul className="works">
            {products.map((product) => (
              <li key={product.id}>
                <button type="button" className="work" onClick={() => onOpen(product.id)}>
                  {product.image ? (
                    <img src={product.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="thumb-placeholder" aria-hidden="true" />
                  )}
                  <span className="work-body">
                    <strong dir="auto">{product.name ?? product.url}</strong>
                    <span className="muted">
                      {product.price ? `${product.price} · ` : ""}modifié le{" "}
                      {formatDate(product.updatedAt)}
                    </span>
                  </span>
                  <span className={`badge badge-state-${product.briefState}`}>
                    {STATE_LABELS[product.briefState] ?? product.briefState}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
