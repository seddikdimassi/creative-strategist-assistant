import {
  BRIEF_QUESTIONS,
  SIMULATED_DERJA_PREFIX,
  type AngleSafety,
  type AngleView,
  type BriefTopic,
  type ConceptView,
  type Hook,
  type Marking,
  type PersonaView,
  type PortfolioView,
} from "@jalgha/core";
import { useCallback, useEffect, useState } from "react";
import { api, type PortfolioState } from "./api.js";
import { formatDate, STATUS_LABELS } from "./ExtractionView.js";

const SAFETY_LABELS: Readonly<Record<AngleSafety, string>> = {
  safe: "Sans promesse de résultat",
  needs_validation: "Promesse à valider par un humain",
  needs_proof: "Promesse à prouver",
  blocked: "Bloqué : promesse de santé ou de résultat garanti",
};

const FORMAT_LABELS: Readonly<Record<string, string>> = {
  ugc_testimonial: "Témoignage (UGC)",
  demo: "Démonstration",
  problem_solution: "Problème → solution",
  before_after: "Avant / après",
  unboxing: "Déballage",
  street_interview: "Micro-trottoir",
  comparison: "Comparaison",
};

const SCRIPT_LABELS: Readonly<Record<Hook["script"], string>> = {
  arabic: "écriture arabe",
  latin: "écriture latine",
  arabizi: "arabizi",
};

const percent = (value: number): string => `${Math.round(value * 100)} %`;

/** « brief:v3#price » → « Prix ». */
function basisLabel(ref: string): string {
  const topic = ref.split("#")[1] ?? "";
  return topic in BRIEF_QUESTIONS ? BRIEF_QUESTIONS[topic as BriefTopic].label : topic;
}

function MarkingLine({ marking }: { readonly marking: Marking }) {
  // La confiance reste consultable au survol : affichée partout, elle n'aidait pas le client.
  const detail = `Confiance ${percent(marking.confidence)}`;
  return (
    <span className="marking">
      <span className={`badge badge-${marking.status}`}>{STATUS_LABELS[marking.status]}</span>{" "}
      <span className="info" title={detail} aria-label={detail} role="img">
        ⓘ
      </span>{" "}
      <span className="muted">
        {marking.sources.length > 0
          ? `Appuyé sur : ${marking.sources.map((s) => basisLabel(s.ref)).join(", ")}`
          : "Aucun appui dans le brief"}
      </span>
    </span>
  );
}

/** Ligne du générateur simulé : on retire le préfixe du texte et on le signale par un badge. */
export function splitSimulated(text: string): {
  readonly text: string;
  readonly simulated: boolean;
} {
  return text.startsWith(SIMULATED_DERJA_PREFIX)
    ? { text: text.slice(SIMULATED_DERJA_PREFIX.length).trim(), simulated: true }
    : { text, simulated: false };
}

const SIMULATED_BADGE = "Simulé · pas encore en Derja";

function HookLine({ hook }: { readonly hook: Hook }) {
  const line = splitSimulated(hook.text);
  return (
    <li className="hook">
      {line.simulated ? (
        // Pas de Derja à montrer : l'idée en français, une seule fois, clairement marquée.
        <p className="hook-text" dir="auto">
          {line.text}
        </p>
      ) : (
        <>
          <p className="hook-text" dir="auto">
            {line.text}
          </p>
          <p className="muted hint">
            {hook.translationFr} · {SCRIPT_LABELS[hook.script]} · registre {hook.register}
          </p>
        </>
      )}
      {line.simulated ? (
        <span className="badge badge-unknown">{SIMULATED_BADGE}</span>
      ) : (
        hook.review === "pending_native_review" && (
          <span className="badge badge-claim">À relire par un locuteur natif</span>
        )
      )}
    </li>
  );
}

function ConceptBlock({ concept }: { readonly concept: ConceptView }) {
  if (concept.locked) return null;
  return (
    <div className="concept">
      <h5>
        {concept.title}{" "}
        <span className="muted">· {FORMAT_LABELS[concept.format] ?? concept.format}</span>
      </h5>
      <p>{concept.description}</p>
      <h6>Hooks (premières secondes)</h6>
      <ul className="hooks">
        {concept.hooks.map((hook) => (
          <HookLine key={hook.id} hook={hook} />
        ))}
      </ul>
      <h6>Mini-script · {concept.miniScript.durationSeconds} s</h6>
      <div className="table-wrap">
        <table className="script">
          <thead>
            <tr>
              <th scope="col">Temps</th>
              <th scope="col">Image</th>
              <th scope="col">Voix off</th>
            </tr>
          </thead>
          <tbody>
            {concept.miniScript.beats.map((beat, index) => {
              const voiceover = splitSimulated(beat.voiceover);
              return (
                <tr key={index}>
                  <td>{beat.timing}</td>
                  <td>
                    {beat.visual}
                    {/* Le texte à l'écran n'existe que sur certains plans : sous l'image, pas en colonne vide. */}
                    {beat.onScreenText.trim() !== "" && (
                      <span className="block on-screen" dir="auto">
                        Texte à l'écran : « {beat.onScreenText} »
                      </span>
                    )}
                  </td>
                  <td>
                    <span dir="auto">{voiceover.text}</span>
                    {voiceover.simulated ? (
                      <span className="badge badge-unknown block-badge">{SIMULATED_BADGE}</span>
                    ) : (
                      <span className="muted hint block">{beat.translationFr}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AngleBlock({ angle }: { readonly angle: AngleView }) {
  return (
    <article className="card angle">
      <div className="brief-head">
        <h4>
          {angle.free && <span className="badge badge-fact">Offert</span>} {angle.title}
        </h4>
        <span className={`badge badge-safety-${angle.safety}`}>{SAFETY_LABELS[angle.safety]}</span>
      </div>
      <p>{angle.promise}</p>
      <MarkingLine marking={angle} />
      <p className="muted hint">
        Force estimée par le modèle : {percent(angle.strength)} (hypothèse, pas une mesure de
        performance).
      </p>
      {angle.compliance.length > 0 && (
        <ul className="compliance">
          {angle.compliance.map((issue) => (
            <li key={issue.rule} className={issue.severity === "block" ? "error" : "warning"}>
              {issue.severity === "block" ? "Bloquant" : "À vérifier"} : « {issue.match} »
            </li>
          ))}
        </ul>
      )}
      {angle.subAngles
        .filter((sub) => !sub.locked)
        .map((sub) => (
          <section key={sub.id} className="sub-angle">
            <h5>Sous-angle : {sub.title}</h5>
            <p className="muted">{sub.rationale}</p>
            {sub.concepts.map((concept) => (
              <ConceptBlock key={concept.id} concept={concept} />
            ))}
          </section>
        ))}
    </article>
  );
}

/** Ce que la version gratuite cache, compté pour un seul bloc « Débloquer ». */
export function lockedCounts(view: PortfolioView): {
  readonly personas: number;
  readonly angles: number;
  readonly concepts: number;
} {
  const visibleConcepts = view.angles
    .filter((angle) => !angle.locked)
    .flatMap((angle) => angle.subAngles.filter((sub) => !sub.locked))
    .flatMap((sub) => sub.concepts.filter((concept) => !concept.locked)).length;
  return {
    personas: view.personas.filter((persona) => persona.locked).length,
    angles: view.angles.filter((angle) => angle.locked).length,
    concepts: Math.max(0, view.counts.concepts - visibleConcepts),
  };
}

/** « 1 autre persona », « 2 autres personas ». */
const others = (count: number, word: string): string | null =>
  count === 0 ? null : count === 1 ? `1 autre ${word}` : `${count} autres ${word}s`;

/** « 2 autres personas, 3 autres angles et 4 concepts ». */
export function lockedSummary(view: PortfolioView): string {
  const locked = lockedCounts(view);
  const parts = [
    others(locked.personas, "persona"),
    others(locked.angles, "angle"),
    locked.concepts === 0 ? null : `${locked.concepts} concept${locked.concepts > 1 ? "s" : ""}`,
  ].filter((part): part is string => part !== null);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} et ${parts.at(-1)}`;
}

function PersonaCard({ persona }: { readonly persona: PersonaView }) {
  if (persona.locked) return null;
  return (
    <div className="card persona">
      <h4>{persona.label}</h4>
      <p>{persona.description}</p>
      {persona.motivations.length > 0 && (
        <p>
          <strong>Motivations :</strong> {persona.motivations.join(" · ")}
        </p>
      )}
      {persona.objections.length > 0 && (
        <p>
          <strong>Objections :</strong> {persona.objections.join(" · ")}
        </p>
      )}
      <MarkingLine marking={persona} />
    </div>
  );
}

type Offer =
  | { readonly step: "closed" }
  | { readonly step: "open" }
  | { readonly step: "ask" }
  | { readonly step: "thanks"; readonly yes: boolean };

export function PortfolioSection(props: {
  readonly productId: string;
  /** Change à chaque modification du brief (version, état) : déclenche un rechargement. */
  readonly briefKey: string;
  /** Retour à l'étape « Brief ». */
  readonly onEditBrief: () => void;
  /** Une génération a été demandée : le serveur a pu confirmer le brief, l'écran parent le relit. */
  readonly onGenerated: () => void;
}) {
  const { productId, briefKey, onEditBrief, onGenerated } = props;
  const [state, setState] = useState<PortfolioState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<Offer>({ step: "closed" });

  const load = useCallback(async () => {
    const result = await api.getPortfolio(productId);
    if (result.ok) setState(result.data);
    else setError(result.message);
  }, [productId]);

  // Recharge quand le brief change (confirmation, correction).
  useEffect(() => {
    void load();
  }, [load, briefKey]);

  async function generate() {
    setBusy(true);
    setError(null);
    const result = await api.generatePortfolio(productId, crypto.randomUUID());
    setBusy(false);
    if (!result.ok) setError(result.message);
    onGenerated();
    await load();
  }

  const onLocked = (target: string) => {
    void api.track("locked_content_click", productId, target);
    setOffer({ step: "open" });
  };

  async function unlock(portfolioId: string) {
    void api.track("unlock_click", productId, `portfolio:${portfolioId}`);
    setBusy(true);
    setError(null);
    const result = await api.unlockPortfolio(productId, portfolioId, crypto.randomUUID());
    setBusy(false);
    if (result.ok) {
      setOffer({ step: "closed" });
      await load();
    } else if (result.code === "insufficient_credits") {
      setOffer({ step: "ask" });
    } else {
      setError(result.message);
    }
  }

  function answer(yes: boolean) {
    void api.track(yes ? "pay_intent_yes" : "pay_intent_no", productId);
    setOffer({ step: "thanks", yes });
  }

  if (state === null) {
    return error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : null;
  }

  const { portfolio } = state;
  const view: PortfolioView | null = portfolio?.view ?? null;

  return (
    <section className="portfolio" aria-labelledby="portfolio-title">
      <div className="card">
        <div className="brief-head">
          <h2 id="portfolio-title">Briefs créatifs</h2>
          <button type="button" className="link" onClick={onEditBrief}>
            Modifier le brief
          </button>
        </div>
        <p className="muted">
          Persona → angle → sous-angle → concept → hook → mini-script, construits à partir de votre
          brief.
        </p>
        {!state.canGenerate && (
          <p className="hint">Renseignez d'abord les champs clés du brief pour générer.</p>
        )}
        {state.canGenerate && (
          <div className="actions">
            <button type="button" onClick={() => void generate()} disabled={busy}>
              {busy
                ? "Génération…"
                : portfolio
                  ? `Régénérer (${state.generationCost} crédit${state.generationCost > 1 ? "s" : ""})`
                  : "Générer les briefs créatifs (gratuit)"}
            </button>
            <span className="muted">
              Solde : {state.balance.available} crédit{state.balance.available > 1 ? "s" : ""}
            </span>
          </div>
        )}
        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>

      {portfolio && view && (
        <>
          {portfolio.stale && (
            <p className="notice" role="note">
              Le brief a changé depuis cette génération. Régénérez pour en tenir compte.
            </p>
          )}
          <p className="muted hint">
            Généré le {formatDate(portfolio.createdAt)} · {view.counts.personas} personas,{" "}
            {view.counts.angles} angles, {view.counts.concepts} concepts, {view.counts.hooks} hooks
            {view.access === "free" ? " · version gratuite" : " · portefeuille complet"}
          </p>
          {view.warnings.length > 0 && (
            <ul className="warnings">
              {view.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}

          <h3>{view.access === "free" ? "Persona" : "Personas"}</h3>
          <div className="persona-grid">
            {view.personas.map((persona) => (
              <PersonaCard key={persona.id} persona={persona} />
            ))}
          </div>

          <h3>{view.access === "free" ? "Angle" : "Angles"}</h3>
          {view.angles
            .filter((angle) => !angle.locked)
            .map((angle) => (
              <AngleBlock key={angle.id} angle={angle} />
            ))}

          {view.access === "free" && offer.step === "closed" && lockedSummary(view) !== "" && (
            // Un seul bloc pour tout ce qui est verrouillé, au lieu de cartes floutées partout.
            <button
              type="button"
              className="unlock-teaser"
              onClick={() => onLocked(`portfolio:${portfolio.id}`)}
            >
              🔒 Débloquer {lockedSummary(view)} ({state.unlockCost} crédit
              {state.unlockCost > 1 ? "s" : ""})
            </button>
          )}

          {offer.step !== "closed" && view.access === "free" && (
            <div className="card unlock" role="dialog" aria-labelledby="unlock-title">
              <h3 id="unlock-title">Débloquer tout le portefeuille</h3>
              {offer.step === "open" && (
                <>
                  <p>
                    {view.counts.personas} personas, {view.counts.angles} angles et{" "}
                    {view.counts.concepts} concepts complets pour {state.unlockCost} crédit
                    {state.unlockCost > 1 ? "s" : ""}. Solde actuel : {state.balance.available}.
                  </p>
                  <div className="actions">
                    <button type="button" onClick={() => void unlock(portfolio.id)} disabled={busy}>
                      Débloquer
                    </button>
                    <button
                      type="button"
                      className="link"
                      onClick={() => setOffer({ step: "closed" })}
                    >
                      Plus tard
                    </button>
                  </div>
                </>
              )}
              {offer.step === "ask" && (
                <>
                  <p>
                    Vous n'avez pas assez de crédits. Le paiement en ligne n'est pas encore ouvert :
                    pendant le test, les crédits sont attribués par notre équipe.
                  </p>
                  <p>
                    <strong>Seriez-vous prêt(e) à payer pour débloquer ce portefeuille ?</strong>
                  </p>
                  <div className="actions">
                    <button type="button" onClick={() => answer(true)}>
                      Oui, je paierais
                    </button>
                    <button type="button" className="secondary" onClick={() => answer(false)}>
                      Non
                    </button>
                  </div>
                </>
              )}
              {offer.step === "thanks" && (
                <p role="status">
                  {offer.yes
                    ? "Merci, c'est noté. Notre équipe vous contactera pour vous attribuer des crédits."
                    : "Merci pour votre réponse, elle nous aide à améliorer l'offre."}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
