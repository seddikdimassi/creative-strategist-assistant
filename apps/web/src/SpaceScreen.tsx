import { useState, type FormEvent } from "react";
import { api, type Tenant, type User } from "./api.js";

function TenantForm(props: {
  readonly tenant: Tenant | null;
  readonly onSaved: (tenant: Tenant) => void;
}) {
  const { tenant, onSaved } = props;
  const [name, setName] = useState(tenant?.name ?? "");
  const [siteUrl, setSiteUrl] = useState(tenant?.siteUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    const input = { name: name.trim(), siteUrl: siteUrl.trim() === "" ? null : siteUrl.trim() };
    const result = tenant ? await api.updateTenant(input) : await api.createTenant(input);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSiteUrl(result.data.tenant.siteUrl ?? "");
    setSaved(true);
    onSaved(result.data.tenant);
  }

  return (
    <form className="stack" onSubmit={onSubmit}>
      <div>
        <label htmlFor="tenant-name">Nom de la marque ou de la boutique</label>
        <input
          id="tenant-name"
          required
          maxLength={80}
          dir="auto"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor="tenant-site">Adresse du site (facultatif)</label>
        <input
          id="tenant-site"
          inputMode="url"
          placeholder="votre-boutique.tn"
          maxLength={2048}
          value={siteUrl}
          onChange={(event) => setSiteUrl(event.target.value)}
        />
      </div>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="confirmed" role="status">
          Espace enregistré.
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={busy}>
          {tenant ? "Enregistrer" : "Créer mon espace"}
        </button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(false);
    const result = await api.changePassword({ currentPassword, newPassword });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setCurrent("");
    setNew("");
    setDone(true);
  }

  return (
    <form className="stack" onSubmit={onSubmit}>
      <div>
        <label htmlFor="pw-current">Mot de passe actuel</label>
        <input
          id="pw-current"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor="pw-new">Nouveau mot de passe</label>
        <input
          id="pw-new"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={128}
          value={newPassword}
          onChange={(event) => setNew(event.target.value)}
        />
        <p className="muted hint">
          10 caractères minimum. Vos autres sessions seront déconnectées.
        </p>
      </div>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="confirmed" role="status">
          Mot de passe modifié.
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={busy}>
          Changer le mot de passe
        </button>
      </div>
    </form>
  );
}

/** « Mon espace » : la marque (tenant) et le compte. Sans espace, seul le formulaire de création est montré. */
export function SpaceScreen(props: {
  readonly user: User;
  readonly tenant: Tenant | null;
  readonly onTenant: (tenant: Tenant) => void;
}) {
  const { user, tenant, onTenant } = props;
  return (
    <>
      <div className="card">
        <h2>{tenant ? "Mon espace" : "Créez votre espace"}</h2>
        {!tenant && (
          <p className="muted">
            Votre espace regroupe vos produits et vos briefs. Ses données restent privées et ne sont
            jamais visibles par d'autres marques.
          </p>
        )}
        <TenantForm tenant={tenant} onSaved={onTenant} />
      </div>

      {tenant && (
        <div className="card">
          <h2>Mon compte</h2>
          <p>
            {user.name} · <span className="muted">{user.email}</span>
          </p>
          <h3>Mot de passe</h3>
          <PasswordForm />
        </div>
      )}
    </>
  );
}
