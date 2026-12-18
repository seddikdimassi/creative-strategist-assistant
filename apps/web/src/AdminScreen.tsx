import { ADMIN_KINDS, MAX_ADMIN_AMOUNT, MAX_REASON_LENGTH, type AdminKind } from "@jalgha/core";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type TenantOverview, type TestMetrics } from "./api.js";
import { formatDate } from "./ExtractionView.js";

const KIND_LABELS: Readonly<Record<AdminKind, string>> = {
  grant: "Attribution",
  bonus: "Bonus",
  refund: "Remboursement",
  admin_adjustment: "Ajustement (positif ou négatif)",
};

const rate = (value: number | null): string =>
  value === null ? "—" : `${Math.round(value * 100)} %`;

function MetricsCard({ metrics }: { readonly metrics: TestMetrics }) {
  const items: readonly (readonly [string, string | number])[] = [
    ["Produits importés", metrics.products],
    [
      "Briefs confirmés",
      `${metrics.productsWithConfirmedBrief} (${rate(metrics.rates.briefConfirmed)})`,
    ],
    ["Produits avec briefs créatifs", metrics.productsWithPortfolio],
    [
      "Clic sur contenu verrouillé",
      `${metrics.productsWithLockedClick} (${rate(metrics.rates.lockedClick)})`,
    ],
    ["Portefeuilles débloqués", metrics.productsUnlocked],
    [
      "Intention de payer : oui / non",
      `${metrics.payIntentYes} / ${metrics.payIntentNo} (${rate(metrics.rates.payIntent)})`,
    ],
  ];
  return (
    <div className="card">
      <h2>Mesure du test</h2>
      <p className="muted hint">
        Taux de briefs confirmés sur les produits importés, de clics sur les produits ayant des
        briefs créatifs, d'intention de payer sur les réponses données. « — » : pas encore de
        données.
      </p>
      <dl className="metrics">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CreditForm(props: { readonly tenant: TenantOverview; readonly onDone: () => void }) {
  const { tenant, onDone } = props;
  const [kind, setKind] = useState<AdminKind>("grant");
  const [amount, setAmount] = useState("5");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ readonly ok: boolean; readonly text: string } | null>(
    null,
  );
  // Une clé par saisie : un double clic ou un renvoi réseau n'attribue jamais deux fois.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isInteger(value) || value === 0) {
      setMessage({ ok: false, text: "Montant entier non nul attendu." });
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await api.adminAddCredits(tenant.id, {
      kind,
      amount: value,
      reason: reason.trim(),
      idempotencyKey,
    });
    setBusy(false);
    if (result.ok) {
      setMessage({ ok: true, text: `Enregistré. Solde : ${result.data.balance.available}.` });
      setReason("");
      setIdempotencyKey(crypto.randomUUID());
      onDone();
    } else {
      setMessage({ ok: false, text: result.message });
    }
  }

  return (
    <form className="stack" onSubmit={(event) => void onSubmit(event)}>
      <label className="field">
        <span>Type d'écriture</span>
        <select value={kind} onChange={(event) => setKind(event.target.value as AdminKind)}>
          {ADMIN_KINDS.map((value) => (
            <option key={value} value={value}>
              {KIND_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Crédits</span>
        <input
          type="number"
          step={1}
          min={kind === "admin_adjustment" ? -MAX_ADMIN_AMOUNT : 1}
          max={MAX_ADMIN_AMOUNT}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          required
        />
      </label>
      <label className="field">
        <span>Motif (obligatoire, visible dans le journal)</span>
        <input
          type="text"
          value={reason}
          maxLength={MAX_REASON_LENGTH}
          onChange={(event) => setReason(event.target.value)}
          required
        />
      </label>
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
      {message && (
        <p className={message.ok ? "muted" : "error"} role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
    </form>
  );
}

/**
 * Administration du test : espaces, attribution manuelle de crédits (aucun paiement en ligne),
 * indicateurs. L'API répond 404 à tout compte non administrateur ; cet écran n'est qu'un confort.
 */
export function AdminScreen() {
  const [tenants, setTenants] = useState<readonly TenantOverview[] | null>(null);
  const [metrics, setMetrics] = useState<TestMetrics | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, stats] = await Promise.all([api.adminTenants(), api.adminMetrics()]);
    if (list.ok) setTenants(list.data.tenants);
    else setError(list.message);
    if (stats.ok) setMetrics(stats.data.metrics);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const current = tenants?.find((tenant) => tenant.id === selected) ?? null;

  return (
    <section className="admin" aria-labelledby="admin-title">
      <h1 id="admin-title">Administration</h1>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {metrics && <MetricsCard metrics={metrics} />}
      <div className="card">
        <h2>Espaces et crédits</h2>
        <p className="muted hint">
          Le journal des crédits est en ajout seul : une erreur se corrige par une nouvelle
          écriture, jamais en modifiant l'ancienne.
        </p>
        {tenants === null && error === null && <p className="muted">Chargement…</p>}
        {tenants && tenants.length === 0 && <p className="muted">Aucun espace pour le moment.</p>}
        {tenants && tenants.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Espace</th>
                  <th scope="col">Propriétaire</th>
                  <th scope="col">Produits</th>
                  <th scope="col">Solde</th>
                  <th scope="col">Créé le</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((tenant) => (
                  <tr key={tenant.id}>
                    <td dir="auto">{tenant.name}</td>
                    <td>{tenant.ownerEmail ?? "—"}</td>
                    <td>{tenant.products}</td>
                    <td>{tenant.available}</td>
                    <td>{formatDate(tenant.createdAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="link"
                        onClick={() => setSelected(tenant.id === selected ? null : tenant.id)}
                        aria-expanded={tenant.id === selected}
                      >
                        Crédits
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {current && (
        <div className="card">
          <h2 dir="auto">Crédits : {current.name}</h2>
          <CreditForm key={current.id} tenant={current} onDone={() => void load()} />
        </div>
      )}
    </section>
  );
}
