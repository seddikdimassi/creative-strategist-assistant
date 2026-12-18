import { useCallback, useEffect, useState } from "react";
import { AdArea } from "./adrun/AdArea.js";
import { AdminScreen } from "./AdminScreen.js";
import { api, type Tenant, type User } from "./api.js";
import { AuthScreen } from "./AuthScreen.js";
import { CreativeArea } from "./creative/CreativeArea.js";
import { LexiconScreen } from "./LexiconScreen.js";
import { LibraryScreen } from "./LibraryScreen.js";
import { ProductScreen } from "./ProductScreen.js";
import { SourcesScreen } from "./SourcesScreen.js";
import { SpaceScreen } from "./SpaceScreen.js";
import { WorksScreen } from "./WorksScreen.js";

/**
 * Navigation par fragment d'URL. L'accueil est le parcours en 4 étapes (PRD v2) : #/pub et
 * #/pub/<id>. Le parcours détaillé en 11 étapes garde son adresse (#/creative, #/creative/nouveau,
 * #/creative/<id>), comme les écrans d'origine : #/travaux, #/travaux/<id>, #/espace, #/sources,
 * #/lexique, #/bibliotheque, #/admin.
 */
type Route =
  | { readonly page: "ads" }
  | { readonly page: "ad"; readonly id: string }
  | { readonly page: "creative" }
  | { readonly page: "creative-new" }
  | { readonly page: "run"; readonly id: string }
  | { readonly page: "works" }
  | { readonly page: "product"; readonly id: string }
  | { readonly page: "space" }
  | { readonly page: "sources" }
  | { readonly page: "lexicon" }
  | { readonly page: "library" }
  | { readonly page: "admin" };

export function parseRoute(hash: string): Route {
  const [first, second] = hash.replace(/^#\/?/, "").split("/");
  if (first === "pub" && second) return { page: "ad", id: decodeURIComponent(second) };
  if (first === "creative" && second === "nouveau") return { page: "creative-new" };
  if (first === "creative" && second) return { page: "run", id: decodeURIComponent(second) };
  if (first === "creative") return { page: "creative" };
  if (first === "travaux" && second) return { page: "product", id: decodeURIComponent(second) };
  if (first === "travaux") return { page: "works" };
  if (first === "espace") return { page: "space" };
  if (first === "sources") return { page: "sources" };
  if (first === "lexique") return { page: "lexicon" };
  if (first === "bibliotheque") return { page: "library" };
  if (first === "admin") return { page: "admin" };
  return { page: "ads" };
}

type NavPage = Exclude<Route["page"], "product" | "run" | "creative-new" | "ad">;

const HREF: Readonly<Record<NavPage, string>> = {
  ads: "#/pub",
  creative: "#/creative",
  works: "#/travaux",
  space: "#/espace",
  sources: "#/sources",
  lexicon: "#/lexique",
  library: "#/bibliotheque",
  admin: "#/admin",
};

type Session =
  | { readonly status: "loading" }
  | { readonly status: "signed-out" }
  | { readonly status: "error"; readonly message: string }
  | {
      readonly status: "signed-in";
      readonly user: User;
      readonly tenant: Tenant | null;
      readonly isAdmin: boolean;
      readonly isReviewer: boolean;
    };

export function App() {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

  const loadSession = useCallback(async () => {
    const result = await api.me();
    if (result.ok) {
      setSession({
        status: "signed-in",
        user: result.data.user,
        tenant: result.data.tenant,
        isAdmin: result.data.isAdmin === true,
        isReviewer: result.data.isReviewer === true,
      });
    } else if (result.status === 401) {
      setSession({ status: "signed-out" });
    } else {
      setSession({ status: "error", message: result.message });
    }
  }, []);

  useEffect(() => {
    void loadSession();
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [loadSession]);

  const go = (hash: string) => {
    window.location.hash = hash;
  };

  async function onSignOut() {
    await api.signOut();
    setSession({ status: "signed-out" });
    go(HREF.ads);
  }

  if (session.status === "loading") {
    return (
      <main>
        <p className="muted">Chargement…</p>
      </main>
    );
  }
  if (session.status === "error") {
    return (
      <main>
        <h1>Creative Strategist Assistant</h1>
        <p className="error" role="alert">
          {session.message}
        </p>
        <button type="button" onClick={() => void loadSession()}>
          Réessayer
        </button>
      </main>
    );
  }
  if (session.status === "signed-out") {
    return <AuthScreen onSignedIn={() => void loadSession()} />;
  }

  const { user, tenant, isAdmin, isReviewer } = session;
  const onTenant = (next: Tenant) => {
    const first = tenant === null;
    setSession({ status: "signed-in", user, tenant: next, isAdmin, isReviewer });
    if (first) go(HREF.ads);
  };
  const creative =
    route.page === "creative" || route.page === "creative-new" || route.page === "run"
      ? route
      : null;
  const ads = route.page === "ads" || route.page === "ad" ? route : null;
  const active: NavPage =
    route.page === "creative" || route.page === "creative-new" || route.page === "run"
      ? "creative"
      : route.page === "ad"
        ? "ads"
        : route.page === "product"
          ? "works"
          : route.page;
  // Un run prend tout l'écran : il a son propre en-tête, avec la progression.
  const fullScreen = tenant !== null && (creative?.page === "run" || ads?.page === "ad");

  return (
    <>
      {!fullScreen && (
        <header className="topbar">
          <div className="topbar-inner">
            <strong className="brand">Creative Strategist Assistant</strong>
            {tenant && (
              <nav aria-label="Navigation principale">
                <a href={HREF.ads} aria-current={active === "ads" ? "page" : undefined}>
                  Mes pubs
                </a>
                <a href={HREF.creative} aria-current={active === "creative" ? "page" : undefined}>
                  Parcours détaillé
                </a>
                <a href={HREF.works} aria-current={active === "works" ? "page" : undefined}>
                  Produits
                </a>
                <a href={HREF.space} aria-current={active === "space" ? "page" : undefined}>
                  Mon espace
                </a>
                <a href={HREF.sources} aria-current={active === "sources" ? "page" : undefined}>
                  Ressources Derja
                </a>
                {isReviewer && (
                  <a href={HREF.lexicon} aria-current={active === "lexicon" ? "page" : undefined}>
                    Lexique
                  </a>
                )}
                {isReviewer && (
                  <a href={HREF.library} aria-current={active === "library" ? "page" : undefined}>
                    Bibliothèque
                  </a>
                )}
                {isAdmin && (
                  <a href={HREF.admin} aria-current={active === "admin" ? "page" : undefined}>
                    Administration
                  </a>
                )}
              </nav>
            )}
            <span className="who">
              <span className="muted" dir="auto">
                {tenant?.name ?? user.email}
              </span>
              <button type="button" className="link" onClick={() => void onSignOut()}>
                Se déconnecter
              </button>
            </span>
          </div>
        </header>
      )}

      {/* Le parcours créatif appartient à un espace : sans espace, on le crée d'abord. */}
      {tenant !== null && ads !== null ? (
        <AdArea userId={user.id} view={ads} go={go} />
      ) : tenant !== null && creative !== null ? (
        <CreativeArea userId={user.id} view={creative} go={go} />
      ) : (
        <main>
          {isAdmin && route.page === "admin" ? (
            <AdminScreen />
          ) : isReviewer && route.page === "lexicon" ? (
            <LexiconScreen userId={user.id} />
          ) : isReviewer && route.page === "library" ? (
            <LibraryScreen />
          ) : tenant === null ? (
            <SpaceScreen user={user} tenant={null} onTenant={onTenant} />
          ) : route.page === "space" ? (
            <SpaceScreen user={user} tenant={tenant} onTenant={onTenant} />
          ) : route.page === "sources" ? (
            <SourcesScreen />
          ) : route.page === "product" ? (
            <ProductScreen key={route.id} id={route.id} onBack={() => go(HREF.works)} />
          ) : (
            <WorksScreen onOpen={(id) => go(`#/travaux/${encodeURIComponent(id)}`)} />
          )}

          <footer className="muted">
            Version de test : briefs créatifs simulés, pas encore écrits en Derja.
          </footer>
        </main>
      )}
    </>
  );
}
