import { AuthorizationError, CimdFetchError } from "@cloudflare/workers-oauth-provider";
import type { Env, GrantProps } from "./env.js";
import { consentPage, errorPage, noTenantPage, pageHeaders, signInPage } from "./pages.js";
import { currentAccount } from "./session.js";

function html(body: string, status = 200, headers?: Headers): Response {
  return new Response(body, { status, headers: pageHeaders(headers) });
}

/**
 * `/oauth/authorize` : la bibliothèque valide la requête (client, redirection exacte, PKCE) ;
 * nous reconnaissons le compte par la session du site et demandons un consentement explicite.
 */
export async function handleAuthorize(
  request: Request,
  env: Env,
  origin: string,
): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const siteUrl = env.SITE_URL ?? origin;
  try {
    if (request.method === "GET") {
      const authRequest = await oauth.parseAuthRequest(request);
      const account = await currentAccount(env, request, origin);
      if (!account) return html(signInPage(siteUrl), 401);
      if (!account.tenant) return html(noTenantPage(siteUrl), 403);
      // Décrire d'abord : un client introuvable ne laisse rien dans KV.
      const details = await oauth.describeConsent(authRequest);
      const consent = await oauth.beginConsent(authRequest);
      return html(consentPage(details, consent.handle, account), 200, consent.headers);
    }

    if (request.method === "POST") {
      const form = await request.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(request, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      // La session est revérifiée au moment d'accorder : c'est elle, pas le formulaire, qui fixe le tenant.
      const account = await currentAccount(env, request, origin);
      if (!account) return html(signInPage(siteUrl), 401);
      if (!account.tenant) return html(noTenantPage(siteUrl), 403);
      const approved = await oauth.approveConsent(request, handle, {
        scope: form.getAll("scope").map(String),
      });
      const props: GrantProps = {
        userId: account.userId,
        tenantId: account.tenant.id,
        tenantName: account.tenant.name,
      };
      const { redirectTo } = await oauth.completeAuthorization({
        request: approved.request,
        // `:` est réservé par la bibliothèque : l'identifiant est encodé.
        userId: encodeURIComponent(account.userId),
        metadata: { tenantId: account.tenant.id },
        scope: approved.request.scope,
        props,
      });
      approved.headers.set("location", redirectTo);
      return new Response(null, { status: 302, headers: approved.headers });
    }

    return new Response(null, { status: 405, headers: { allow: "GET, POST" } });
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) {
      // Client et redirection déjà validés : l'erreur peut lui être renvoyée.
      return Response.redirect(error.redirectTo, 302);
    }
    if (error instanceof AuthorizationError) return html(errorPage(error.description), 400);
    if (error instanceof CimdFetchError) {
      return html(errorPage("Cette application n'a pas pu être vérifiée."), 400);
    }
    throw error;
  }
}
