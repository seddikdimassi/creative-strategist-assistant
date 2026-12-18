import { describe, expect, it } from "vitest";
import { findComplianceIssues } from "../creative/compliance.js";
import { TN_MARKET } from "../market/tn.js";
import {
  ANGLES,
  BATTLEFIELDS,
  DIAGNOSTIC_QUESTION_COUNT,
  DEMO_SERUM,
  OUTPUT_IDS,
  RUN_STEPS,
  STAGINGS,
  anglesFor,
  applyRunAction,
  blocker,
  bolderAngle,
  buildLaunchBriefs,
  buildOutputs,
  challengeBattlefield,
  checkAlignment,
  createRun,
  defendInBattle,
  deriveNorthStar,
  launchBriefText,
  mainSpec,
  minImpressions,
  missionSummary,
  outputText,
  parseRuns,
  planPortfolio,
  readLearningRound,
  recommendBattlefield,
  runProgress,
  serializeRuns,
  suggestedShortlist,
  DEFAULT_MISSION,
  type ChallengeLevel,
  type CreativeRun,
  type RunAction,
  type StrategistMode,
} from "./index.js";

const NOW = "2026-12-07T10:00:00.000Z";
const ADS = TN_MARKET.ads;

function newRun(
  mode: StrategistMode = "classic",
  challenge: ChallengeLevel = "direct",
): CreativeRun {
  return createRun({
    id: "run-1",
    now: NOW,
    entry: { kind: "link", label: DEMO_SERUM.url, category: "cosmetics" },
    mode,
    challenge,
    number: 1,
  });
}

const act = (run: CreativeRun, ...actions: RunAction[]): CreativeRun =>
  actions.reduce((current, action) => applyRunAction(current, action, NOW), run);

const lastAssistant = (run: CreativeRun) =>
  [...run.diagnostic.turns].reverse().find((turn) => turn.from === "assistant");

/** Mission validée, diagnostic ouvert. */
function atDiagnostic(mode?: StrategistMode, challenge?: ChallengeLevel): CreativeRun {
  return act(
    newRun(mode, challenge),
    { type: "set_mission", mission: DEFAULT_MISSION },
    { type: "advance" },
    { type: "advance" },
  );
}

/** Jusqu'au concept : terrain et angle choisis. */
function atConcept(
  mode: StrategistMode = "classic",
  battlefieldId = "trust",
  angleId = "trust.transparency",
): CreativeRun {
  return act(
    atDiagnostic(mode),
    { type: "advance" },
    { type: "choose_battlefield", id: battlefieldId },
    { type: "advance" },
    { type: "advance" },
    { type: "pick_angle", angleId },
    { type: "advance" },
  );
}

const EXAMPLE = "Je veux cibler les femmes de 25 à 35 ans avec des problèmes de peau.";
const FOLLOW_UP =
  "Quel problème veux-tu traiter en premier : les imperfections actuelles, les marques après l'acné ou une routine trop compliquée ? Ces situations ne déclenchent pas le même achat.";

describe("données de démonstration (produit fictif)", () => {
  it("ne contient que les faits lus sur la page", () => {
    expect(DEMO_SERUM.price).toEqual({ amount: 79, currency: "TND" });
    expect(DEMO_SERUM.format).toBe("30 ml");
    expect(DEMO_SERUM.unknown).toContain("Mode d'emploi");
  });

  it("propose quatre terrains, chacun avec quatre angles du plus sûr au plus audacieux", () => {
    expect(BATTLEFIELDS).toHaveLength(4);
    for (const field of BATTLEFIELDS) {
      const levels = ANGLES.filter((item) => item.battlefieldId === field.id).map(
        (item) => item.audacity,
      );
      expect(levels.sort()).toEqual([1, 2, 3, 4]);
    }
    expect(new Set(ANGLES.map((item) => item.id)).size).toBe(ANGLES.length);
  });

  it("n'écrit aucune promesse interdite dans les textes destinés au public", () => {
    for (const item of ANGLES) {
      const spoken = [item.body, ...item.promise, ...Object.values(item.hooks), ...item.film];
      const blocking = findComplianceIssues(spoken).filter((issue) => issue.severity === "block");
      expect(blocking, item.id).toEqual([]);
    }
    for (const field of BATTLEFIELDS) {
      expect(
        findComplianceIssues([field.voice]).filter((issue) => issue.severity === "block"),
      ).toEqual([]);
    }
  });
});

describe("Mission", () => {
  it("reformule la mission avec le budget et les moyens", () => {
    expect(missionSummary(DEFAULT_MISSION, DEMO_SERUM)).toBe(
      "Tu veux trouver un angle pour vendre le sérum Éclat Net cette semaine avec 100 $ et des vidéos tournées au téléphone. Je vais privilégier des concepts rapides à produire et éviter les idées qui demandent une preuve que tu n'as pas.",
    );
    expect(
      missionSummary({ ...DEFAULT_MISSION, budget: { kind: "unknown" } }, DEMO_SERUM),
    ).toContain("sans budget fixé pour l'instant");
  });

  it("bloque la suite tant que la mission n'est pas validée, puis avance", () => {
    const run = newRun();
    expect(blocker(run)).toBe("Complète ta Mission : objectif, budget, délai et ressources.");
    expect(act(run, { type: "advance" }).step).toBe("mission");
    const next = act(run, { type: "set_mission", mission: DEFAULT_MISSION }, { type: "advance" });
    expect(next.step).toBe("analysis");
    expect(runProgress(next)).toEqual({ position: 2, total: RUN_STEPS.length, percent: 18 });
  });
});

describe("Diagnostic : l'assistant conteste", () => {
  it("pose une première question après un mot d'accueil", () => {
    const run = atDiagnostic();
    expect(run.diagnostic.turns.map((turn) => turn.kind)).toEqual(["intro", "question"]);
    expect(lastAssistant(run)?.text).toBe("À qui veux-tu vendre Éclat Net en premier ?");
  });

  it("conteste une cible trop large avec la réponse attendue (niveau Direct)", () => {
    const run = act(atDiagnostic("classic", "direct"), { type: "answer", text: EXAMPLE });
    const reply = lastAssistant(run);
    expect(reply?.kind).toBe("challenge");
    expect(reply?.text).toBe(`C'est encore trop large. ${FOLLOW_UP}`);
    expect(reply?.suggestions).toContain("Les marques après l'acné");
    // Rien n'est enregistré tant que la contestation est ouverte.
    expect(run.cards.audience.status).toBe("unknown");
  });

  it("adapte le ton au niveau de challenge", () => {
    const soft = act(atDiagnostic("classic", "soft"), { type: "answer", text: EXAMPLE });
    const blunt = act(atDiagnostic("classic", "very_direct"), { type: "answer", text: EXAMPLE });
    expect(lastAssistant(soft)?.text).toBe(
      `C'est un bon début, mais encore un peu large. ${FOLLOW_UP}`,
    );
    expect(lastAssistant(blunt)?.text).toContain("tu parles à tout le monde, donc à personne");
  });

  it("enregistre la cible et le problème après la précision, et saute la question déjà réglée", () => {
    const run = act(
      atDiagnostic(),
      { type: "answer", text: EXAMPLE },
      { type: "answer", text: "Les marques après l'acné" },
    );
    expect(run.cards.audience).toMatchObject({
      status: "confirmed",
      text: "Les femmes de 25 à 35 ans avec des problèmes de peau.",
    });
    expect(run.cards.problem).toMatchObject({
      status: "confirmed",
      text: "Les marques après l'acné",
    });
    expect(run.cards.problem.note).toContain("demande une preuve");
    // La question « quel problème » est sautée : on passe à la situation.
    expect(lastAssistant(run)?.text).toContain("juste avant qu'elle cherche un sérum");
  });

  it("ne conteste qu'une fois : il ne bloque jamais", () => {
    const run = act(
      atDiagnostic(),
      { type: "answer", text: EXAMPLE },
      { type: "answer", text: EXAMPLE },
    );
    expect(run.diagnostic.pending).toBeNull();
    expect(run.cards.audience.status).toBe("confirmed");
    expect(lastAssistant(run)?.kind).toBe("question");
  });

  it("accepte « je ne sais pas » et le marque comme hypothèse", () => {
    const run = act(atDiagnostic(), { type: "answer", text: "Je ne sais pas" });
    expect(run.cards.audience.status).toBe("hypothesis");
    expect(
      run.diagnostic.turns.some((turn) => turn.text.includes("Je pars sur une hypothèse")),
    ).toBe(true);
  });

  it("refuse de reprendre une promesse de santé", () => {
    const run = act(
      atDiagnostic(),
      { type: "answer", text: "Celles qui ont déjà essayé plusieurs sérums sans être convaincues" },
      { type: "answer", text: "On va guérir leur peau" },
    );
    const reply = lastAssistant(run);
    expect(reply?.kind).toBe("challenge");
    expect(reply?.text).toContain("une promesse de santé");
    const after = act(run, { type: "answer", text: "On va guérir leur peau" });
    expect(after.cards.problem.status).toBe("risk");
  });

  it("écarte les avant/après et les arguments non prouvés", () => {
    let run = atDiagnostic();
    const answers = [
      "Celles qui ont déjà essayé plusieurs sérums sans être convaincues",
      "Les imperfections actuelles",
      "Elle a déjà essayé plusieurs produits sans être convaincue",
      "Une routine simple qu'elle arrive à suivre",
      "Le prix",
    ];
    for (const text of answers) run = act(run, { type: "answer", text });
    expect(lastAssistant(run)?.text).toContain("ce qu'on dit quand on n'est pas convaincu");
    run = act(run, { type: "answer", text: "Savoir combien de temps dure le flacon" });
    expect(run.cards.objection.text).toBe("Le prix : savoir combien de temps dure le flacon.");

    run = act(run, { type: "answer", text: "Il est formulé par des docteurs" });
    expect(lastAssistant(run)?.text).toContain("Peux-tu les nommer");
    run = act(run, { type: "answer", text: "Non, pas pour l'instant" });
    expect(run.cards.differentiation).toMatchObject({ status: "risk" });

    run = act(run, { type: "answer", text: "Des photos avant/après" });
    expect(lastAssistant(run)?.text).toContain("je ne les utilise pas");
    run = act(run, { type: "answer", text: "Rien d'autre pour l'instant" });
    expect(run.cards.proof.text).toBe("Le produit et son packaging.");

    run = act(run, { type: "answer", text: "Pas de résultat garanti" });
    expect(run.diagnostic.done).toBe(true);
    expect(run.cards.risk.status).toBe("confirmed");
  });

  it("se termine en huit questions au plus, même sans aucune réponse précise", () => {
    let run = atDiagnostic();
    let answers = 0;
    while (!run.diagnostic.done && answers < 20) {
      run = act(run, { type: "answer", text: "Je ne sais pas" });
      answers += 1;
    }
    expect(run.diagnostic.done).toBe(true);
    expect(answers).toBeLessThanOrEqual(DIAGNOSTIC_QUESTION_COUNT);
    expect(DIAGNOSTIC_QUESTION_COUNT).toBeLessThanOrEqual(8);
  });

  it("laisse avancer sans avoir répondu", () => {
    const run = act(atDiagnostic(), { type: "advance" });
    expect(run.step).toBe("battlefield");
  });
});

describe("Battlefield", () => {
  it("recommande la confiance quand il n'y a pas de preuve", () => {
    expect(recommendBattlefield(newRun().cards).id).toBe("trust");
  });

  it("recommande la simplicité quand le problème confirmé est la routine", () => {
    const run = act(
      atDiagnostic(),
      { type: "answer", text: EXAMPLE },
      { type: "answer", text: "Une routine trop compliquée" },
    );
    expect(recommendBattlefield(run.cards).id).toBe("simplify");
  });

  it("challenge le choix des marques : commencer par la confiance", () => {
    const text = challengeBattlefield("marks", newRun().cards, "direct");
    expect(text).toContain("Je te déconseille de commencer par là.");
    expect(text).toContain("Commence par la confiance");
    expect(text).toContain("une preuve de résultat que tu n'as pas");
  });

  it("donne le contre-argument même quand il est d'accord", () => {
    const run = act(
      atDiagnostic(),
      { type: "advance" },
      { type: "choose_battlefield", id: "trust" },
      { type: "challenge_battlefield" },
    );
    expect(run.battlefieldChallenge).toContain("Bon choix.");
    expect(run.battlefieldChallenge).toContain("ne fait pas rêver");
  });

  it("exige un terrain avant d'ouvrir l'Angle Lab", () => {
    const run = act(atDiagnostic(), { type: "advance" });
    expect(blocker(run)).toBe("Choisis un battlefield.");
  });
});

describe("Angle Lab et Creative Battle", () => {
  it("montre plus d'angles quand le mode est plus audacieux, quatre au plus", () => {
    expect(anglesFor("trust", "classic")).toHaveLength(2);
    expect(anglesFor("trust", "growth")).toHaveLength(3);
    expect(anglesFor("trust", "wild")).toHaveLength(4);
  });

  it("propose deux angles pour la Battle et laisse le commerçant en changer", () => {
    expect(suggestedShortlist("trust", "wild")).toEqual(["trust.transparency", "trust.refusal"]);
    const run = act(
      atDiagnostic("growth"),
      { type: "advance" },
      { type: "choose_battlefield", id: "trust" },
      { type: "advance" },
    );
    expect(run.shortlist).toEqual(["trust.transparency", "trust.label"]);
    const changed = act(run, { type: "toggle_shortlist", angleId: "trust.skeptic" });
    expect(changed.shortlist).toEqual(["trust.label", "trust.skeptic"]);
    expect(blocker(act(changed, { type: "toggle_shortlist", angleId: "trust.label" }))).toBe(
      "Garde deux angles pour la Creative Battle.",
    );
  });

  it("défend l'angle que l'on peut tourner tout de suite", () => {
    const [safe, skeptic] = anglesFor("trust", "classic");
    if (!safe || !skeptic) throw new Error("angles manquants");
    const opinion = defendInBattle(safe, skeptic, newRun().cards, "classic", "direct");
    expect(opinion.defends).toBe("trust.transparency");
    expect(opinion.text).toContain("C'est toi qui décides.");
  });

  it("défend le plus audacieux en mode Go Wild quand les deux sont faisables", () => {
    const safe = ANGLES.find((item) => item.id === "trust.transparency");
    const wild = ANGLES.find((item) => item.id === "trust.refusal");
    if (!safe || !wild) throw new Error("angles manquants");
    expect(defendInBattle(safe, wild, newRun().cards, "wild", "direct").defends).toBe(
      "trust.refusal",
    );
    expect(defendInBattle(safe, wild, newRun().cards, "classic", "direct").defends).toBe(
      "trust.transparency",
    );
  });
});

describe("Creative North Star", () => {
  it("réunit les neuf rubriques à partir des choix du commerçant", () => {
    const star = deriveNorthStar(atConcept());
    expect(star).not.toBeNull();
    expect(Object.keys(star ?? {})).toEqual([
      "audience",
      "situation",
      "problem",
      "tension",
      "angle",
      "promise",
      "proofs",
      "avoid",
      "audacity",
    ]);
    expect(star?.angle).toContain("La transparence d'abord");
    expect(star?.promise).toBe(
      "Tu vois exactement ce que tu achètes : le produit, son usage et ce que le prix inclut.",
    );
    expect(star?.avoid.split("\n")).toContain("Résultat garanti");
    expect(star?.audacity).toBe("Sûr (niveau 1 sur 4)");
  });

  it("ne change que sur une action explicite du commerçant", () => {
    const run = atConcept();
    const edited = act(run, {
      type: "edit_north_star",
      key: "audience",
      value: "Les sceptiques du skincare",
    });
    expect(deriveNorthStar(edited)?.audience).toBe("Les sceptiques du skincare");
    // Une régénération ne touche jamais au North Star.
    const regenerated = act(edited, { type: "regenerate" }, { type: "regenerate" });
    expect(deriveNorthStar(regenerated)).toEqual(deriveNorthStar(edited));
    // Vider le champ revient à la valeur déduite.
    const reset = act(edited, { type: "edit_north_star", key: "audience", value: "  " });
    expect(deriveNorthStar(reset)).toEqual(deriveNorthStar(run));
  });
});

describe("verrous et régénération", () => {
  it("change tout ce qui n'est pas verrouillé, et dit quoi", () => {
    const run = atConcept();
    const before = run.concept;
    const after = act(run, { type: "regenerate" }).concept;
    expect(after?.tone).not.toBe(before?.tone);
    expect(after?.hook).not.toBe(before?.hook);
    expect(after?.promiseTake).not.toBe(before?.promiseTake);
    expect(after?.staging).not.toBe(before?.staging);
    expect(after?.take).toBe(1);
    expect(after?.lastChanges).toContain("Angle : inchangé (Creative North Star).");
  });

  it("ne change jamais un élément verrouillé", () => {
    const locked = act(
      atConcept(),
      { type: "toggle_lock", key: "hook" },
      { type: "toggle_lock", key: "promise" },
      { type: "toggle_lock", key: "product" },
      { type: "toggle_lock", key: "tone" },
    );
    let run = locked;
    for (let index = 0; index < 5; index += 1) run = act(run, { type: "regenerate" });
    expect(run.concept).toMatchObject({
      hook: locked.concept?.hook,
      tone: locked.concept?.tone,
      promiseTake: locked.concept?.promiseTake,
      staging: locked.concept?.staging,
    });
    expect(run.concept?.lastChanges).toContain("Hook : inchangé (verrouillé).");
    expect(mainSpec(run)?.promiseLine).toBe(mainSpec(locked)?.promiseLine);
  });

  it("garde le hook verrouillé quand le reste change", () => {
    const locked = act(atConcept(), { type: "toggle_lock", key: "hook" });
    const after = act(locked, { type: "regenerate" });
    expect(after.concept?.hook).toBe(locked.concept?.hook);
    expect(after.concept?.tone).not.toBe(locked.concept?.tone);
    expect(act(after, { type: "set_tone", tone: "premium" }).concept?.hook).toBe(
      locked.concept?.hook,
    );
  });

  it("verrouille le hook réécrit par le commerçant", () => {
    const run = act(atConcept(), { type: "edit_hook", text: "Regarde ce flacon." });
    expect(run.concept).toMatchObject({ hook: "Regarde ce flacon.", hookEdited: true });
    expect(run.concept?.locks.hook).toBe(true);
    expect(act(run, { type: "regenerate" }).concept?.hook).toBe("Regarde ce flacon.");
  });

  it("ne laisse pas ouvrir les verrous de l'angle et des interdits", () => {
    const run = act(
      atConcept(),
      { type: "toggle_lock", key: "angle" },
      { type: "toggle_lock", key: "forbidden" },
    );
    expect(run.concept?.locks).toMatchObject({ angle: true, forbidden: true });
  });

  it("respecte le verrou de langue et celui du ton", () => {
    const run = act(
      atConcept(),
      { type: "toggle_lock", key: "language" },
      { type: "set_language", language: "derja" },
      { type: "toggle_lock", key: "tone" },
      { type: "set_tone", tone: "funny" },
    );
    expect(run.concept).toMatchObject({ language: "fr", tone: "simple" });
  });

  it("propose l'angle plus audacieux du même terrain, sans l'appliquer", () => {
    const safe = ANGLES.find((item) => item.id === "trust.transparency");
    const wild = ANGLES.find((item) => item.id === "trust.refusal");
    if (!safe || !wild) throw new Error("angles manquants");
    expect(bolderAngle(safe)?.id).toBe("trust.skeptic");
    expect(bolderAngle(wild)).toBeNull();
    const switched = act(atConcept("growth"), { type: "pick_angle", angleId: "trust.label" });
    expect(switched.angleId).toBe("trust.label");
    expect(switched.shortlist).toContain("trust.label");
    expect(switched.concept?.take).toBe(0);
  });
});

describe("Creative Prompt Engine", () => {
  const run = atConcept();
  const spec = mainSpec(run);
  if (!spec) throw new Error("créa manquante");
  const outputs = buildOutputs(spec);

  it("produit les dix sorties, dans l'ordre", () => {
    expect(outputs.map((output) => output.id)).toEqual([...OUTPUT_IDS]);
    expect(outputs.map((output) => output.title)).toEqual([
      "1. Description produit",
      "2. Copy publicitaire",
      "3. Script vidéo",
      "4. Storyboard",
      "5. Shot list",
      "6. Prompt image",
      "7. Prompt vidéo",
      "8. Version française",
      "9. Version Derja tunisienne",
      "10. Version arabe",
    ]);
  });

  it("garde chaque sortie cohérente avec le North Star", () => {
    const text = (id: string) =>
      outputs
        .filter((output) => output.id === id)
        .map(outputText)
        .join("");
    expect(text("copy")).toContain(spec.hook);
    expect(text("copy")).toContain(spec.promiseLine);
    expect(text("script")).toContain("0–2 s · Hook");
    expect(text("image_prompt")).toContain(spec.northStar.promise);
    expect(text("video_prompt")).toContain("Éléments à exclure : Résultat garanti");
    expect(text("fr")).toContain("Éclat Net · 30 ml · 79 TND");
    expect(text("product")).toContain("Page lue le 06/12/2026");
  });

  it("n'invente aucune ligne en Derja ni en arabe", () => {
    const derja = outputs.find((output) => output.id === "derja");
    const arabic = outputs.find((output) => output.id === "ar");
    expect(derja?.state).toBe("to_review");
    expect(derja?.lines[1]).toEqual({ label: "Ta version", text: "Pas encore écrite." });
    expect(arabic?.state).toBe("not_requested");
    // Aucun caractère arabe n'est produit par l'assistant.
    expect(outputs.map(outputText).join("\n")).not.toMatch(/[؀-ۿ]/);
  });

  it("reprend la version Derja écrite par le commerçant, à faire relire", () => {
    const written = act(run, { type: "set_draft", language: "derja", text: "نص تجريبي" });
    const written_spec = mainSpec(written);
    if (!written_spec) throw new Error("créa manquante");
    const derja = buildOutputs(written_spec).find((output) => output.id === "derja");
    expect(derja?.lines[0]?.text).toBe(
      "Écrite par toi. À faire relire par un natif avant diffusion.",
    );
    expect(derja?.lines[1]?.text).toBe("نص تجريبي");
    expect(derja?.state).toBe("to_review");
  });

  it("ouvre la version arabe seulement si elle est demandée", () => {
    const asked = mainSpec(act(run, { type: "request_arabic", requested: true }));
    if (!asked) throw new Error("créa manquante");
    expect(buildOutputs(asked).find((output) => output.id === "ar")?.state).toBe("to_review");
  });

  it("adapte le script à la durée", () => {
    const long = mainSpec(act(run, { type: "set_duration", duration: 30 }));
    if (!long) throw new Error("créa manquante");
    const script = buildOutputs(long).find((output) => output.id === "script");
    expect(script?.lines.map((item) => item.label)).toContain("16–22 s · Objection");
  });

  it("utilise une mise en scène existante pour chaque version", () => {
    let current = run;
    for (let index = 0; index < STAGINGS.length + 1; index += 1) {
      expect(STAGINGS).toContain(mainSpec(current)?.staging);
      current = act(current, { type: "regenerate" });
    }
  });
});

describe("cohérence (Creative Alignment Score)", () => {
  it("valide une créa française sur un angle sans preuve à réunir", () => {
    const run = atConcept();
    const spec = mainSpec(run);
    if (!spec) throw new Error("créa manquante");
    const alignment = checkAlignment(spec, run.cards);
    expect(alignment).toMatchObject({ score: 6, total: 6 });
  });

  it("signale une langue non relue, une preuve manquante et un hook interdit", () => {
    const run = act(
      atConcept("classic", "trust", "trust.skeptic"),
      { type: "set_language", language: "derja" },
      { type: "edit_hook", text: "Un résultat garanti sur ta peau." },
    );
    const spec = mainSpec(run);
    if (!spec) throw new Error("créa manquante");
    const failed = checkAlignment(spec, run.cards)
      .items.filter((item) => !item.ok)
      .map((item) => item.id);
    expect(failed).toEqual(["hook", "claims", "proof", "language"]);
  });
});

describe("Budget & Portfolio", () => {
  const withBudget = (usd: number | null, mode: StrategistMode = "classic") =>
    act(atConcept(mode), {
      type: "set_budget",
      budget: usd === null ? { kind: "unknown" } : { kind: "amount", usd },
    });

  it("répartit un petit budget en 60 / 25 / 15", () => {
    const plan = planPortfolio(withBudget(100), ADS);
    expect(plan).toMatchObject({ tier: "small", split: { exploit: 60, iterate: 25, explore: 15 } });
    expect(plan?.rows.map((row) => [row.role, row.costUsd])).toEqual([
      ["exploit", 60],
      ["iterate", 25],
      ["explore", 15],
    ]);
    expect(plan?.status).toBe("hypothesis");
    expect(plan?.sources[0]?.ref).toContain("règle terrain");
  });

  it("garde le total égal au budget, quel que soit le montant", () => {
    for (const usd of [20, 37, 100, 155, 200, 333, 400, 1000]) {
      const plan = planPortfolio(withBudget(usd), ADS);
      const total = plan?.rows.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
      expect(total, `${usd} $`).toBe(usd);
    }
  });

  it("élargit le portfolio avec le budget, huit créas au plus", () => {
    const medium = planPortfolio(withBudget(200), ADS);
    expect(medium).toMatchObject({
      tier: "medium",
      split: { exploit: 50, iterate: 30, explore: 20 },
    });
    expect(medium?.rows).toHaveLength(6);
    expect(new Set(medium?.rows.map((row) => row.angleId)).size).toBeGreaterThanOrEqual(3);
    const large = planPortfolio(withBudget(1000), ADS);
    expect(large?.tier).toBe("large");
    expect(large?.rows.length).toBeLessThanOrEqual(8);
    expect(large?.notes.join(" ")).toContain("n'est pas encore définie");
  });

  it("dit honnêtement quand le budget ne permet pas de tester", () => {
    const none = planPortfolio(withBudget(10), ADS);
    expect(none).toMatchObject({ tier: "none", split: null });
    expect(none?.rows.map((row) => row.costUsd)).toEqual([null]);
    const unknown = planPortfolio(withBudget(null), ADS);
    expect(unknown?.tier).toBe("unknown");
    expect(unknown?.rows).toHaveLength(3);
    expect(unknown?.notes.join(" ")).toContain("entre 15 $ et 50 $");
  });

  it("place le pari audacieux tôt en mode Go Wild", () => {
    const plan = planPortfolio(withBudget(100, "wild"), ADS);
    expect(plan?.rows.map((row) => row.role)).toEqual(["exploit", "iterate", "wild"]);
  });

  it("porte le hook du concept sur la créa principale", () => {
    const run = act(withBudget(100), { type: "edit_hook", text: "Regarde ce flacon." });
    expect(planPortfolio(run, ADS)?.rows[0]?.hook).toBe("Regarde ce flacon.");
  });
});

describe("Launch Brief", () => {
  it("prépare une fiche complète par créa", () => {
    const run = atConcept();
    const briefs = buildLaunchBriefs(run, ADS);
    expect(briefs).toHaveLength(3);
    const first = briefs[0];
    if (!first) throw new Error("fiche manquante");
    const labels = first.fields.map((field) => field.label);
    for (const label of [
      "Objectif",
      "Angle",
      "Concept",
      "Hook",
      "Script",
      "Shot list",
      "Texte à l'écran",
      "Voix off",
      "Appel à l'action",
      "Format",
      "Durée",
      "Langue",
      "Preuves nécessaires",
      "Claims interdits",
      "À valider avant diffusion",
      "Budget recommandé",
      "Événement à mesurer",
    ]) {
      expect(labels).toContain(label);
    }
    const text = launchBriefText(run, first);
    expect(text).toContain("# Launch Brief · Créa 1 · La transparence d'abord");
    expect(text).toContain("60 $ sur la durée du test");
  });

  it("donne à chaque créa son propre angle et son propre hook", () => {
    const briefs = buildLaunchBriefs(atConcept(), ADS);
    const hooks = briefs.map((brief) => brief.fields.find((field) => field.label === "Hook")?.text);
    expect(new Set(hooks).size).toBe(briefs.length);
    expect(briefs[2]?.title).toBe("Créa 3 · Le sceptique raconte");
  });
});

describe("Learning Round", () => {
  it("demande un volume minimal tiré de la règle terrain", () => {
    expect(minImpressions(ADS)).toBe(3750);
  });

  it("lit jusqu'où chaque créa est allée, sans désigner de gagnant", () => {
    const round = readLearningRound(
      ["c1", "c2", "c3", "c4"],
      {
        c1: { spendUsd: 30, impressions: 9000, hookRate: 22, ctr: 1.4, addToCart: 3, purchases: 0 },
        c2: { spendUsd: 25, impressions: 8000, hookRate: 30, ctr: 0, addToCart: 0, purchases: 0 },
        c3: { spendUsd: 5, impressions: 900, hookRate: 40, ctr: 3, addToCart: 1, purchases: 1 },
      },
      ADS,
    );
    expect(round.readings.map((reading) => reading.signal)).toEqual([
      "intention",
      "attention",
      "insufficient",
      "insufficient",
    ]);
    expect(round.leadingId).toBe("c1");
    expect(round.winnerDeclared).toBe(false);
    expect(round.summary).toContain("Ce n'est pas un gagnant");
    expect(round.nextTest).toContain("l'achat bloque");
  });

  it("ne conclut rien sans données", () => {
    const round = readLearningRound(["c1"], {}, ADS);
    expect(round.leadingId).toBeNull();
    expect(round.nextTest).toContain("Laisse tourner");
  });

  it("enregistre les résultats saisis, en refusant les valeurs impossibles", () => {
    const run = act(
      atConcept(),
      { type: "set_result", id: "c1", key: "impressions", value: 5000 },
      { type: "set_result", id: "c1", key: "ctr", value: -2 },
    );
    expect(run.results["c1"]).toMatchObject({ impressions: 5000, ctr: null, purchases: null });
  });
});

describe("Creative Run : navigation et session", () => {
  it("parcourt les onze étapes de bout en bout", () => {
    let run = atConcept();
    expect(run.step).toBe("concept");
    for (let index = 0; index < 4; index += 1) run = act(run, { type: "advance" });
    expect(run.step).toBe("learning");
    expect(run.reached).toBe("learning");
    // Dernière étape : rien après.
    expect(act(run, { type: "advance" }).step).toBe("learning");
  });

  it("permet de revenir en arrière, pas de sauter en avant", () => {
    const run = atConcept();
    expect(act(run, { type: "go", step: "diagnostic" }).step).toBe("diagnostic");
    expect(act(run, { type: "go", step: "launch" }).step).toBe("concept");
  });

  it("repart du terrain quand le commerçant en change", () => {
    const run = act(
      atConcept(),
      { type: "go", step: "battlefield" },
      { type: "choose_battlefield", id: "value" },
    );
    expect(run).toMatchObject({ angleId: null, concept: null, reached: "battlefield" });
    expect(run.shortlist).toEqual(["value.receipt", "value.duration"]);
  });

  it("adapte les angles proposés quand le mode change avant le choix", () => {
    const run = act(
      atDiagnostic("classic"),
      { type: "advance" },
      { type: "choose_battlefield", id: "trust" },
      { type: "advance" },
      { type: "set_settings", mode: "wild" },
    );
    expect(run.shortlist).toEqual(["trust.transparency", "trust.refusal"]);
  });

  it("date chaque modification, et seulement les modifications", () => {
    const run = newRun();
    const later = "2026-12-08T09:00:00.000Z";
    expect(applyRunAction(run, { type: "advance" }, later)).toBe(run);
    expect(
      applyRunAction(run, { type: "set_mission", mission: DEFAULT_MISSION }, later).updatedAt,
    ).toBe(later);
  });

  it("enregistre et relit une session, en ignorant ce qui est illisible", () => {
    const run = atConcept();
    expect(parseRuns(serializeRuns([run]))).toEqual([run]);
    expect(parseRuns(null)).toEqual([]);
    expect(parseRuns("pas du json")).toEqual([]);
    expect(parseRuns(JSON.stringify({ version: 0, runs: [run] }))).toEqual([]);
    expect(parseRuns(JSON.stringify({ version: 1, runs: [{ id: 3 }, run] }))).toEqual([run]);
  });
});
