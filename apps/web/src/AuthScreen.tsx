import { useState, type FormEvent } from "react";
import { api } from "./api.js";

type Mode = "sign-in" | "sign-up";

export function AuthScreen({ onSignedIn }: { readonly onSignedIn: () => void }) {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result =
      mode === "sign-up"
        ? await api.signUp({ name: name.trim(), email: email.trim(), password })
        : await api.signIn({ email: email.trim(), password });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPassword("");
    onSignedIn();
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  return (
    <main className="auth">
      <header>
        <h1>Creative Strategist Assistant</h1>
        <p className="muted">Comprendre vos produits, puis écrire vos publicités en Derja.</p>
      </header>

      <div className="card">
        <div className="tabs" role="tablist" aria-label="Accès au compte">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign-in"}
            className={mode === "sign-in" ? "tab active" : "tab"}
            onClick={() => switchMode("sign-in")}
          >
            Se connecter
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign-up"}
            className={mode === "sign-up" ? "tab active" : "tab"}
            onClick={() => switchMode("sign-up")}
          >
            Créer un compte
          </button>
        </div>

        <form className="stack" onSubmit={onSubmit}>
          {mode === "sign-up" && (
            <div>
              <label htmlFor="auth-name">Votre nom</label>
              <input
                id="auth-name"
                autoComplete="name"
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          )}
          <div>
            <label htmlFor="auth-email">E-mail</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="auth-password">Mot de passe</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
              required
              minLength={mode === "sign-up" ? 10 : undefined}
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {mode === "sign-up" && <p className="muted hint">10 caractères minimum.</p>}
          </div>

          {error !== null && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy}>
            {busy ? "Un instant…" : mode === "sign-up" ? "Créer mon compte" : "Se connecter"}
          </button>
        </form>
      </div>

      <p className="muted hint">
        Mot de passe oublié : la réinitialisation par e-mail n'est pas encore disponible.
      </p>
    </main>
  );
}
