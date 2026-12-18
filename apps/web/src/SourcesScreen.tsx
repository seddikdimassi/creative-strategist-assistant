import {
  sourceScope,
  sourceVerdict,
  tnDerja,
  type LanguagePackSource,
  type SourceScope,
  type SourceVerdict,
} from "@jalgha/language-packs";

const SCOPE_LABELS: Readonly<Record<SourceScope, string>> = {
  client: "Peut alimenter le lexique client",
  internal_evaluation: "Évaluation interne seulement",
  none: "Non utilisée",
};

const VERDICT_LABELS: Readonly<Record<SourceVerdict, string>> = {
  ok: "Utilisable",
  ok_with_obligations: "Utilisable sous conditions",
  needs_review: "À valider",
  blocked: "Bloquée",
};

const VERDICT_HELP: Readonly<Record<SourceVerdict, string>> = {
  ok: "Licence permissive. Attribution à conserver si la licence l'exige.",
  ok_with_obligations:
    "Usage commercial permis, avec attribution et partage à l'identique des dérivés.",
  needs_review:
    "Licence ambiguë, ou corpus agrégé dont les licences des sources d'origine restent à vérifier.",
  blocked: "Licence absente (tous droits réservés) ou non commerciale : inutilisable dans un SaaS.",
};

const KIND_LABELS: Readonly<Record<LanguagePackSource["kind"], string>> = {
  text: "Texte",
  parallel: "Traduction",
  audio: "Audio",
  benchmark: "Évaluation",
  model: "Modèle",
};

const ORDER: readonly SourceVerdict[] = ["ok", "ok_with_obligations", "needs_review", "blocked"];

export function SourcesScreen() {
  const sources = tnDerja.sources;
  return (
    <>
      <div className="card">
        <h2>Ressources Derja</h2>
        <p className="muted">
          Corpus, données de traduction et modèles recensés pour le pack <code>{tnDerja.id}</code>.
          Licence et version vérifiées à la source. « Accessible publiquement » ne veut pas dire «
          exploitable commercialement » : chaque ressource porte un verdict d'usage.
        </p>
        <p className="muted hint">
          Aucune de ces données n'est encore chargée dans l'outil, et aucune expression Derja n'est
          valide avant relecture par un locuteur natif. Le lexique servi aux clients est
          propriétaire : seules les sources à licence permissive peuvent l'alimenter.
        </p>
      </div>

      {ORDER.map((verdict) => {
        const group = sources.filter((source) => sourceVerdict(source) === verdict);
        if (group.length === 0) return null;
        return (
          <div className="card" key={verdict}>
            <h3>
              <span className={`badge badge-verdict-${verdict}`}>{VERDICT_LABELS[verdict]}</span>{" "}
              <span className="muted count">· {group.length}</span>
            </h3>
            <p className="muted hint">{VERDICT_HELP[verdict]}</p>
            <ul className="sources">
              {group.map((source) => (
                <li key={source.id}>
                  <div className="brief-head">
                    {source.url ? (
                      <a href={source.url} target="_blank" rel="noreferrer noopener">
                        {source.title}
                      </a>
                    ) : (
                      <strong>{source.title}</strong>
                    )}
                    <span className="muted">
                      {KIND_LABELS[source.kind]} · licence {source.license ?? "aucune déclarée"}
                      {source.revision ? ` · révision ${source.revision}` : ""} · vérifiée le{" "}
                      {source.retrievedAt}
                    </span>
                    <span className={`badge badge-scope-${sourceScope(source)}`}>
                      {SCOPE_LABELS[sourceScope(source)]}
                    </span>
                  </div>
                  {source.restriction && (
                    <p className="hint">
                      Décision du {source.restriction.decidedAt} : {source.restriction.reason}{" "}
                      {source.restriction.legalReview === "pending"
                        ? "Validation juridique en attente."
                        : "Validée juridiquement."}
                    </p>
                  )}
                  {source.note && <p className="muted hint">{source.note}</p>}
                  {source.upstream && source.upstream.length > 1 && (
                    <details>
                      <summary className="hint">
                        {source.upstream.length} sources d'origine, licences à vérifier
                      </summary>
                      <ul className="upstream">
                        {source.upstream.map((origin) => (
                          <li key={origin.id}>
                            {origin.url ? (
                              <a href={origin.url} target="_blank" rel="noreferrer noopener">
                                {origin.id}
                              </a>
                            ) : (
                              origin.id
                            )}
                            {origin.lines
                              ? ` · ${origin.lines.toLocaleString("fr-FR")} lignes`
                              : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}
