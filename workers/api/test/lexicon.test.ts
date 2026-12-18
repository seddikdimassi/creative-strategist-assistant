import { createMockLlmProvider, type LlmProvider } from "@jalgha/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Env } from "../src/index.js";
import { createTestDb } from "./d1.js";
import { createHarness } from "./harness.js";
import { ORIGIN } from "./harness.js";

let env: Env;
let dispose: () => Promise<void>;

beforeAll(async () => {
  const test = await createTestDb();
  dispose = test.dispose;
  env = {
    DB: test.db,
    BETTER_AUTH_SECRET: "s".repeat(16) + crypto.randomUUID(),
    BETTER_AUTH_URL: ORIGIN,
  };
});
afterAll(async () => {
  await dispose();
});

/** Fournisseur simulé qui garde la dernière invite, pour vérifier ce qui est transmis au modèle. */
const mock = createMockLlmProvider();
let lastPrompt = "";
const capturing: LlmProvider = {
  id: mock.id,
  simulated: true,
  complete: (request) => {
    lastPrompt = request.prompt;
    return mock.complete(request);
  },
};
const h = createHarness(() => env, { llm: capturing });

interface Entry {
  id: string;
  term: string;
  status: string;
  version: number;
  proposedBy: string;
  reviewedBy: string | null;
  regions: string[];
}

const draft = (overrides: Record<string, unknown> = {}) => ({
  term: "barcha",
  script: "arabizi",
  meaningFr: "beaucoup",
  register: "familier",
  regions: [],
  sector: "general",
  example: null,
  origin: "native_contribution",
  sourceId: null,
  evidenceUrl: null,
  ...overrides,
});

/** Deux relecteurs (pour les quatre yeux) et un compte ordinaire. */
let alice: { cookie: string; userId: string };
let bilel: { cookie: string; userId: string };
let client: { cookie: string; userId: string };
let reviewers: Partial<Env>;

beforeAll(async () => {
  alice = await h.signUp("alice-lexique@example.tn");
  bilel = await h.signUp("bilel-lexique@example.tn");
  client = await h.signUp("client-lexique@example.tn");
  reviewers = { REVIEWER_USER_IDS: `${alice.userId},${bilel.userId}` };
});

const asAlice = (path: string, opts: { method?: string; body?: unknown } = {}) =>
  h.call(path, { cookie: alice.cookie, env: reviewers, ...opts });
const asBilel = (path: string, opts: { method?: string; body?: unknown } = {}) =>
  h.call(path, { cookie: bilel.cookie, env: reviewers, ...opts });

async function propose(overrides: Record<string, unknown> = {}): Promise<Entry> {
  const response = await asAlice("/api/v1/lexicon", { body: draft(overrides) });
  expect(response.status).toBe(201);
  return response.json["entry"] as Entry;
}

describe("lexique : accès", () => {
  it("est invisible pour un compte qui n'est ni relecteur ni administrateur", async () => {
    const list = await h.call("/api/v1/lexicon", { cookie: client.cookie, env: reviewers });
    expect(list.status).toBe(404);
    const create = await h.call("/api/v1/lexicon", {
      cookie: client.cookie,
      env: reviewers,
      body: draft({ term: "intrus" }),
    });
    expect(create.status).toBe(404);
    const me = await h.call("/api/v1/me", { cookie: client.cookie, env: reviewers });
    expect(me.json["isReviewer"]).toBe(false);
  });

  it("un relecteur voit les options du pack, sans source réservée à l'évaluation interne", async () => {
    const me = await asAlice("/api/v1/me");
    expect(me.json["isReviewer"]).toBe(true);
    const list = await asAlice("/api/v1/lexicon");
    expect(list.status).toBe(200);
    const options = list.json["options"] as { regions: string[]; sources: { id: string }[] };
    expect(options.regions).toHaveLength(24);
    expect(options.sources.map((s) => s.id).join()).not.toMatch(/linagora/i);
  });

  it("un administrateur est aussi relecteur", async () => {
    const list = await h.call("/api/v1/lexicon", {
      cookie: client.cookie,
      env: { ADMIN_USER_IDS: client.userId },
    });
    expect(list.status).toBe(200);
  });

  it("refuse une écriture venue d'une autre origine", async () => {
    const response = await h.call("/api/v1/lexicon", {
      cookie: alice.cookie,
      env: reviewers,
      origin: "https://malveillant.example",
      body: draft({ term: "csrf" }),
    });
    expect(response.status).toBe(403);
  });
});

describe("lexique : proposition et relecture", () => {
  it("propose, refuse le doublon et la source réservée à l'évaluation interne", async () => {
    const entry = await propose({ term: "Yesser  behi", regions: ["Tunis", "Sfax"] });
    expect(entry).toMatchObject({ status: "proposed", version: 1, proposedBy: alice.userId });
    expect(entry.regions).toEqual(["Sfax", "Tunis"]);

    const duplicate = await asBilel("/api/v1/lexicon", { body: draft({ term: "yesser behi" }) });
    expect(duplicate.status).toBe(409);
    // Même mot dans une autre écriture : entrée distincte.
    expect(
      (await asBilel("/api/v1/lexicon", { body: draft({ term: "yesser behi", script: "latin" }) }))
        .status,
    ).toBe(201);

    const linagora = await asAlice("/api/v1/lexicon", {
      body: draft({
        term: "mel corpus",
        origin: "licensed_source",
        sourceId: "linagora/Tunisian_Derja_Dataset",
      }),
    });
    expect(linagora.status).toBe(422);
    expect((linagora.json["error"] as { code: string }).code).toBe("source_not_client_servable");

    const noEvidence = await asAlice("/api/v1/lexicon", {
      body: draft({ term: "vu en pub", origin: "public_observation" }),
    });
    expect((noEvidence.json["error"] as { code: string }).code).toBe("evidence_required");
  });

  it("valide à quatre yeux, avec concurrence optimiste, et garde l'historique", async () => {
    const entry = await propose({ term: "mezyena" });
    const self = await asAlice(`/api/v1/lexicon/${entry.id}/review`, {
      body: { action: "validate", note: null, baseVersion: 1 },
    });
    expect(self.status).toBe(422);
    expect((self.json["error"] as { code: string }).code).toBe("self_review");

    const validated = await asBilel(`/api/v1/lexicon/${entry.id}/review`, {
      body: { action: "validate", note: null, baseVersion: 1 },
    });
    expect(validated.status).toBe(200);
    expect(validated.json["entry"]).toMatchObject({
      status: "validated",
      version: 2,
      reviewedBy: bilel.userId,
    });

    const stale = await asBilel(`/api/v1/lexicon/${entry.id}/review`, {
      body: { action: "reject", note: "retrait", baseVersion: 1 },
    });
    expect(stale.status).toBe(409);

    // Une modification renvoie l'entrée en relecture.
    const edited = await asAlice(`/api/v1/lexicon/${entry.id}`, {
      method: "PATCH",
      body: { ...draft({ term: "mezyena", meaningFr: "jolie, belle" }), baseVersion: 2 },
    });
    expect(edited.status).toBe(200);
    expect(edited.json["entry"]).toMatchObject({
      status: "proposed",
      version: 3,
      reviewedBy: null,
    });

    const history = await asAlice(`/api/v1/lexicon/${entry.id}/history`);
    const events = history.json["events"] as {
      action: string;
      version: number;
      actorUserId: string;
    }[];
    expect(events.map((e) => [e.action, e.version])).toEqual([
      ["propose", 1],
      ["validate", 2],
      ["edit", 3],
    ]);
    expect((history.json["people"] as Record<string, string>)[bilel.userId]).toBe("Test");
  });

  it("rejette avec un motif seulement", async () => {
    const entry = await propose({ term: "faux-ami" });
    const noNote = await asBilel(`/api/v1/lexicon/${entry.id}/review`, {
      body: { action: "reject", note: " ", baseVersion: 1 },
    });
    expect((noNote.json["error"] as { code: string }).code).toBe("note_required");
    const rejected = await asBilel(`/api/v1/lexicon/${entry.id}/review`, {
      body: { action: "reject", note: "Pas employé dans ce sens", baseVersion: 1 },
    });
    expect(rejected.json["entry"]).toMatchObject({ status: "rejected" });

    const list = await asAlice("/api/v1/lexicon?status=rejected");
    expect((list.json["entries"] as Entry[]).map((e) => e.term)).toContain("faux-ami");
  });

  it("l'historique est en ajout seul et une entrée ne se supprime pas", async () => {
    const entry = await propose({ term: "indélébile" });
    await expect(
      env.DB.prepare("UPDATE lexicon_event SET note = 'x' WHERE entry_id = ?1")
        .bind(entry.id)
        .run(),
    ).rejects.toThrow(/ajout seul/);
    await expect(
      env.DB.prepare("DELETE FROM lexicon_event WHERE entry_id = ?1").bind(entry.id).run(),
    ).rejects.toThrow(/ajout seul/);
    await expect(
      env.DB.prepare("DELETE FROM lexicon_entry WHERE id = ?1").bind(entry.id).run(),
    ).rejects.toThrow(/ne se supprime pas/);
    // Quatre yeux garantis aussi par la base.
    await expect(
      env.DB.prepare(
        "UPDATE lexicon_entry SET status = 'validated', reviewed_by = proposed_by WHERE id = ?1",
      )
        .bind(entry.id)
        .run(),
    ).rejects.toThrow(/CHECK/);
  });
});

describe("lexique : génération", () => {
  it("transmet au modèle les seules expressions validées", async () => {
    const valid = await propose({
      term: "ya3tik essa7a",
      meaningFr: "merci (litt. que Dieu te donne la santé)",
    });
    await asBilel(`/api/v1/lexicon/${valid.id}/review`, {
      body: { action: "validate", note: null, baseVersion: 1 },
    });
    await propose({ term: "encore-en-relecture" });

    const { cookie } = await h.withTenant("marque-lexique@example.tn");
    const productId = await h.addProduct(cookie);
    await h.confirmProduct(cookie, productId);
    const generated = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: crypto.randomUUID() },
    });
    expect(generated.status).toBe(201);
    expect(lastPrompt).toContain("ya3tik essa7a");
    expect(lastPrompt).not.toContain("encore-en-relecture");
    expect(lastPrompt).not.toContain("faux-ami");
  });
});
