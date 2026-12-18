import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import type { Account } from "./session.js";
import { READ_SCOPE } from "./env.js";

/**
 * Pages HTML de l'autorisation. Tout ce qui vient du client MCP (nom, domaine, portées, redirection)
 * est choisi par un inconnu (enregistrement dynamique) : tout est échappé, sans exception.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

const SCOPE_LABELS: Readonly<Record<string, string>> = {
  [READ_SCOPE]:
    "Lecture seule de votre espace jalgha. Aucune modification, aucune génération, aucune dépense de crédits.",
};

function scopeLabel(scope: string): string {
  return SCOPE_LABELS[scope] ?? `Portée inconnue : ${scope}`;
}

const STYLE = `body{font-family:system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;line-height:1.5;color:#1f2328}
h1{font-size:1.4rem}.warn{background:#fff4e5;border:1px solid #f0b46c;padding:.75rem;border-radius:6px}
.muted{color:#59636e}button{font:inherit;padding:.5rem 1rem;margin-right:.5rem;cursor:pointer}
code{word-break:break-all}`;

/** En-têtes de toutes nos pages : pas de cache, pas d'intégration dans un cadre, aucun script. */
export function pageHeaders(headers: Headers = new Headers()): Headers {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  // Pas de `form-action` : la réponse au formulaire redirige vers le client MCP, que Chrome bloquerait.
  headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  );
  return headers;
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><style>${STYLE}</style></head>
<body>${body}</body></html>`;
}

/** Portées affichées et accordées : celles demandées, ou la lecture si le client n'en demande aucune. */
export function grantedScopes(requested: readonly string[]): string[] {
  return requested.length > 0 ? [...requested] : [READ_SCOPE];
}

export function consentPage(details: ConsentDescription, handle: string, account: Account): string {
  const name = escapeHtml(details.clientName);
  const origin = details.clientDomain
    ? `Publiée par <strong>${escapeHtml(details.clientDomain)}</strong>.`
    : "Cette application s'est enregistrée elle-même : son nom n'est pas vérifié.";
  const scopes = grantedScopes(details.scope);
  const tenant = account.tenant ? escapeHtml(account.tenant.name) : "";
  return layout(
    `Autoriser ${details.clientName}`,
    `<h1>Autoriser <strong>${name}</strong> à accéder à votre espace jalgha ?</h1>
<p>${origin} L'accès sera envoyé à <strong>${escapeHtml(details.redirectHost)}</strong>.</p>
${
  details.redirectIsLoopback
    ? `<p class="warn"><strong>L'accès part vers une application de votre ordinateur.</strong> Continuez seulement si vous venez de lancer la connexion depuis elle.</p>`
    : ""
}
<p>Compte : <strong>${escapeHtml(account.email)}</strong><br>Espace : <strong>${tenant}</strong></p>
<p>Cette application pourra :</p>
<ul>${scopes.map((scope) => `<li>${escapeHtml(scopeLabel(scope))}</li>`).join("")}</ul>
<form method="post">
<input type="hidden" name="handle" value="${escapeHtml(handle)}">
${scopes.map((scope) => `<input type="hidden" name="scope" value="${escapeHtml(scope)}">`).join("\n")}
<p><button type="submit" name="decision" value="approve">Autoriser</button>
<button type="submit" name="decision" value="deny">Refuser</button></p>
</form>
<p class="muted">Cet accès expire au plus tard sept jours après votre autorisation ; il faudra alors autoriser de nouveau.</p>`,
  );
}

export function signInPage(signInUrl: string): string {
  return layout(
    "Connexion requise",
    `<h1>Connectez-vous d'abord à jalgha</h1>
<p>Pour autoriser une application MCP, ouvrez <a href="${escapeHtml(signInUrl)}" target="_blank" rel="noopener">jalgha</a> dans un autre onglet et connectez-vous, puis <strong>rechargez cette page</strong>.</p>`,
  );
}

export function noTenantPage(siteUrl: string): string {
  return layout(
    "Espace requis",
    `<h1>Créez d'abord votre espace</h1>
<p>Votre compte n'a pas encore d'espace jalgha. Créez-le sur <a href="${escapeHtml(siteUrl)}" target="_blank" rel="noopener">jalgha</a>, puis rechargez cette page.</p>`,
  );
}

export function errorPage(message: string): string {
  return layout(
    "Autorisation impossible",
    `<h1>Autorisation impossible</h1><p>${escapeHtml(message)}</p>
<p class="muted">Relancez la connexion depuis votre application MCP.</p>`,
  );
}
