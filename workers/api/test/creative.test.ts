import {
  keyFieldProgress,
  type LlmProvider,
  type PortfolioView,
  type ProductBrief,
} from "@jalgha/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Env } from "../src/index.js";
import { createTestDb } from "./d1.js";
import { createHarness, ORIGIN } from "./harness.js";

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

const h = createHarness(() => env);

/** Fournisseur qui échoue toujours : sert à vérifier que les crédits réservés sont relâchés. */
const failing: LlmProvider = {
  id: "failing",
  simulated: false,
  complete: async () => ({ ok: false, error: "provider_error", providerId: "failing" }),
};
const hFailing = createHarness(() => env, { llm: failing });

const key = () => crypto.randomUUID();

interface PortfolioPayload {
  id: string;
  stale: boolean;
  view: PortfolioView;
}

async function balance(cookie: string): Promise<{ available: number; held: number }> {
  const response = await h.call("/api/v1/credits", { cookie });
  return response.json["balance"] as { available: number; held: number };
}

async function grant(adminCookie: string, adminId: string, tenantId: string, amount: number) {
  return h.call(`/api/v1/admin/tenants/${tenantId}/credits`, {
    cookie: adminCookie,
    env: { ADMIN_USER_IDS: adminId },
    body: { kind: "grant", amount, reason: "Test pilote", idempotencyKey: key() },
  });
}

describe("génération des briefs créatifs", () => {
  /** Renseigne les champs clés encore inconnus, comme le ferait le client à l'écran « Brief ». */
  async function fillKeyFields(cookie: string, productId: string): Promise<number> {
    const product = await h.call(`/api/v1/products/${productId}`, { cookie });
    const start = (product.json["product"] as { brief: ProductBrief }).brief;
    let version = start.version;
    for (const topic of keyFieldProgress(start).missing) {
      const saved = await h.call(`/api/v1/products/${productId}/brief`, {
        cookie,
        body: { action: "answer", baseVersion: version, topic, answer: `Réponse ${topic}` },
      });
      version = (saved.json["brief"] as { version: number }).version;
    }
    return version;
  }

  it("refuse de générer tant qu'un champ clé est inconnu, et nomme ce qui manque", async () => {
    const { cookie } = await h.withTenant("gen-avant@example.tn");
    const productId = await h.addProduct(cookie);
    const before = await h.call(`/api/v1/products/${productId}/portfolio`, { cookie });
    expect(before.json).toMatchObject({ canGenerate: false });

    const response = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: key() },
    });
    expect(response.status).toBe(409);
    expect(response.json).toMatchObject({ error: { code: "key_fields_missing" } });
    expect((response.json["error"] as { message: string }).message).toContain("Cible");
  });

  it("« Générer » vaut confirmation : le brief est confirmé en une version, sans étape à part", async () => {
    const { cookie } = await h.withTenant("gen-implicite@example.tn");
    const productId = await h.addProduct(cookie);
    const version = await fillKeyFields(cookie, productId);
    const ready = await h.call(`/api/v1/products/${productId}/portfolio`, { cookie });
    expect(ready.json).toMatchObject({ canGenerate: true, portfolio: null });

    const generated = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: key() },
    });
    expect(generated.status).toBe(201);
    expect(generated.json).toMatchObject({ portfolio: { stale: false } });

    const after = await h.call(`/api/v1/products/${productId}`, { cookie });
    const brief = (after.json["product"] as { brief: ProductBrief }).brief;
    expect(brief).toMatchObject({
      version: version + 1,
      state: "recommendations_allowed",
      confirmedVersion: version + 1,
    });
    // Les champs secondaires restent inconnus : rien n'a été inventé pour eux.
    expect(brief.entries.find((entry) => entry.topic === "margin")?.origin).toBe("unknown");
  });

  it("génère gratuitement la première fois, en vue freemium, et rejoue une demande sans la refaire", async () => {
    const { cookie } = await h.withTenant("gen-libre@example.tn");
    const productId = await h.addProduct(cookie);
    await h.confirmProduct(cookie, productId);

    const before = await h.call(`/api/v1/products/${productId}/portfolio`, { cookie });
    expect(before.json).toMatchObject({
      portfolio: null,
      canGenerate: true,
      generationCost: 0,
      simulated: true,
    });

    const requestKey = key();
    const created = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: requestKey },
    });
    expect(created.status).toBe(201);
    const portfolio = created.json["portfolio"] as PortfolioPayload;
    expect(portfolio.view.access).toBe("free");
    expect(portfolio.view.meta.simulated).toBe(true);
    expect(portfolio.view.personas.filter((p) => !p.locked)).toHaveLength(1);
    expect(portfolio.view.angles.filter((a) => !a.locked)).toHaveLength(1);

    const replay = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: requestKey },
    });
    expect(replay.status).toBe(200);
    expect((replay.json["portfolio"] as PortfolioPayload).id).toBe(portfolio.id);
    expect(await balance(cookie)).toEqual({ available: 0, held: 0 });
  });

  it("une régénération coûte des crédits : refusée sans solde, réservée puis capturée avec", async () => {
    const admin = await h.signUp("admin-gen@example.tn");
    const { cookie, tenantId } = await h.withTenant("gen-payant@example.tn");
    const productId = await h.addProduct(cookie);
    await h.confirmProduct(cookie, productId);
    const generate = () =>
      h.call(`/api/v1/products/${productId}/portfolio`, {
        cookie,
        body: { idempotencyKey: key() },
      });

    expect((await generate()).status).toBe(201);
    const refused = await generate();
    expect(refused.status).toBe(402);
    expect(refused.json).toMatchObject({ error: { code: "insufficient_credits" } });
    expect(await balance(cookie)).toEqual({ available: 0, held: 0 });

    expect((await grant(admin.cookie, admin.userId, tenantId, 2)).status).toBe(201);
    expect((await generate()).status).toBe(201);
    expect(await balance(cookie)).toEqual({ available: 1, held: 0 });

    const ledger = await h.call("/api/v1/credits", { cookie });
    const kinds = (ledger.json["entries"] as { kind: string }[]).map((e) => e.kind);
    expect(kinds).toEqual(["capture", "hold", "grant"]);
  });

  it("relâche les crédits réservés si la génération échoue", async () => {
    const admin = await h.signUp("admin-echec@example.tn");
    const { cookie, tenantId } = await h.withTenant("gen-echec@example.tn");
    const productId = await h.addProduct(cookie);
    await h.confirmProduct(cookie, productId);
    await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: key() },
    });
    await grant(admin.cookie, admin.userId, tenantId, 1);

    const failed = await hFailing.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: key() },
    });
    expect(failed.status).toBe(502);
    expect(failed.json).toMatchObject({ error: { code: "generation_failed" } });
    expect(await balance(cookie)).toEqual({ available: 1, held: 0 });
  });

  it("ne débite jamais plus que le solde, même avec des demandes simultanées", async () => {
    const admin = await h.signUp("admin-course@example.tn");
    const { cookie, tenantId } = await h.withTenant("gen-course@example.tn");
    const productId = await h.addProduct(cookie);
    await h.confirmProduct(cookie, productId);
    await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: key() },
    });
    await grant(admin.cookie, admin.userId, tenantId, 1);

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        h.call(`/api/v1/products/${productId}/portfolio`, {
          cookie,
          body: { idempotencyKey: key() },
        }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 402)).toHaveLength(4);
    expect(await balance(cookie)).toEqual({ available: 0, held: 0 });
  });
});

describe("déblocage du portefeuille", () => {
  it("débloque contre des crédits, une seule fois", async () => {
    const admin = await h.signUp("admin-unlock@example.tn");
    const { cookie, tenantId } = await h.withTenant("unlock@example.tn");
    const productId = await h.addProduct(cookie);
    await h.confirmProduct(cookie, productId);
    const created = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      body: { idempotencyKey: key() },
    });
    const { id } = created.json["portfolio"] as PortfolioPayload;
    const unlock = () =>
      h.call(`/api/v1/products/${productId}/portfolio/${id}/unlock`, {
        cookie,
        body: { idempotencyKey: key() },
      });

    const poor = await unlock();
    expect(poor.status).toBe(402);

    await grant(admin.cookie, admin.userId, tenantId, 3);
    const unlocked = await unlock();
    expect(unlocked.status).toBe(200);
    const view = (unlocked.json["portfolio"] as PortfolioPayload).view;
    expect(view.access).toBe("unlocked");
    expect(view.personas.every((p) => !p.locked)).toBe(true);
    expect(await balance(cookie)).toEqual({ available: 2, held: 0 });

    // Second déblocage (autre clé) : déjà payé, aucun nouveau débit.
    const again = await unlock();
    expect(again.status).toBe(200);
    expect(await balance(cookie)).toEqual({ available: 2, held: 0 });

    const read = await h.call(`/api/v1/products/${productId}/portfolio`, { cookie });
    expect((read.json["portfolio"] as PortfolioPayload).view.access).toBe("unlocked");
  });
});

describe("administration des crédits", () => {
  it("est invisible pour un non-administrateur", async () => {
    const { cookie, tenantId } = await h.withTenant("pas-admin@example.tn");
    expect((await h.call("/api/v1/admin/tenants", { cookie })).status).toBe(404);
    const self = await h.call(`/api/v1/admin/tenants/${tenantId}/credits`, {
      cookie,
      body: { kind: "grant", amount: 100, reason: "moi", idempotencyKey: key() },
    });
    expect(self.status).toBe(404);
    expect(await balance(cookie)).toEqual({ available: 0, held: 0 });
    const me = await h.call("/api/v1/me", { cookie });
    expect(me.json["isAdmin"]).toBe(false);
  });

  it("liste les espaces et valide chaque écriture (motif, montant, solde positif)", async () => {
    const admin = await h.signUp("admin-liste@example.tn");
    const { tenantId } = await h.withTenant("client-liste@example.tn");
    const adminEnv = { ADMIN_USER_IDS: `autre, ${admin.userId}` };

    const me = await h.call("/api/v1/me", { cookie: admin.cookie, env: adminEnv });
    expect(me.json["isAdmin"]).toBe(true);
    const list = await h.call("/api/v1/admin/tenants", { cookie: admin.cookie, env: adminEnv });
    expect(list.status).toBe(200);
    expect((list.json["tenants"] as { id: string }[]).some((t) => t.id === tenantId)).toBe(true);

    const post = (body: Record<string, unknown>) =>
      h.call(`/api/v1/admin/tenants/${tenantId}/credits`, {
        cookie: admin.cookie,
        env: adminEnv,
        body: { idempotencyKey: key(), ...body },
      });
    expect((await post({ kind: "grant", amount: 5, reason: "  " })).status).toBe(422);
    expect((await post({ kind: "hold", amount: 5, reason: "x" })).status).toBe(400);
    expect((await post({ kind: "grant", amount: 5, reason: "Pilote" })).status).toBe(201);
    const negative = await post({ kind: "admin_adjustment", amount: -6, reason: "Erreur" });
    expect(negative.status).toBe(422);
    expect(negative.json).toMatchObject({ error: { code: "negative_balance" } });
    const ok = await post({ kind: "admin_adjustment", amount: -2, reason: "Correction" });
    expect(ok.json["balance"]).toEqual({ available: 3, held: 0 });

    const same = key();
    expect(
      (await post({ kind: "bonus", amount: 1, reason: "x", idempotencyKey: same })).status,
    ).toBe(201);
    expect(
      (await post({ kind: "bonus", amount: 1, reason: "x", idempotencyKey: same })).status,
    ).toBe(201);
    const ledger = await h.call(`/api/v1/admin/tenants/${tenantId}/credits`, {
      cookie: admin.cookie,
      env: adminEnv,
    });
    expect(ledger.json["balance"]).toEqual({ available: 4, held: 0 });
  });
});

describe("ledger append-only", () => {
  it("la base refuse toute modification ou suppression d'écriture", async () => {
    const admin = await h.signUp("admin-ledger@example.tn");
    const { tenantId } = await h.withTenant("ledger@example.tn");
    await grant(admin.cookie, admin.userId, tenantId, 1);
    await expect(
      env.DB.prepare(`UPDATE credit_ledger SET amount = 1000 WHERE tenant_id = ?1`)
        .bind(tenantId)
        .run(),
    ).rejects.toThrow(/append-only/);
    await expect(
      env.DB.prepare(`DELETE FROM credit_ledger WHERE tenant_id = ?1`).bind(tenantId).run(),
    ).rejects.toThrow(/append-only/);
  });
});

describe("isolation entre espaces", () => {
  it("un autre espace ne lit, ne génère ni ne débloque jamais le portefeuille", async () => {
    const owner = await h.withTenant("proprio-portfolio@example.tn");
    const intruder = await h.withTenant("intrus-portfolio@example.tn");
    const productId = await h.addProduct(owner.cookie);
    await h.confirmProduct(owner.cookie, productId);
    const created = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie: owner.cookie,
      body: { idempotencyKey: key() },
    });
    const { id } = created.json["portfolio"] as PortfolioPayload;

    expect(
      (await h.call(`/api/v1/products/${productId}/portfolio`, { cookie: intruder.cookie })).status,
    ).toBe(404);
    expect(
      (
        await h.call(`/api/v1/products/${productId}/portfolio`, {
          cookie: intruder.cookie,
          body: { idempotencyKey: key() },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await h.call(`/api/v1/products/${productId}/portfolio/${id}/unlock`, {
          cookie: intruder.cookie,
          body: { idempotencyKey: key() },
        })
      ).status,
    ).toBe(404);
  });

  it("une écriture exige notre origine (CSRF)", async () => {
    const { cookie } = await h.withTenant("csrf-portfolio@example.tn");
    const productId = await h.addProduct(cookie);
    const response = await h.call(`/api/v1/products/${productId}/portfolio`, {
      cookie,
      origin: "https://pirate.example",
      body: { idempotencyKey: key() },
    });
    expect(response.status).toBe(403);
  });
});

describe("mesure du test", () => {
  it("enregistre les clics et l'intention de payer, dans l'espace de la session", async () => {
    const admin = await h.signUp("admin-mesure@example.tn");
    const { cookie } = await h.withTenant("mesure@example.tn");
    const other = await h.withTenant("mesure-autre@example.tn");
    const productId = await h.addProduct(cookie);
    const track = (who: string, body: Record<string, unknown>) =>
      h.call("/api/v1/events", { cookie: who, body });

    expect(
      (await track(cookie, { kind: "locked_content_click", productId, target: "persona:p2" }))
        .status,
    ).toBe(201);
    expect((await track(cookie, { kind: "pay_intent_yes", productId })).status).toBe(201);
    // Produit d'un autre espace, type inconnu, cible mal formée : refusés.
    expect((await track(other.cookie, { kind: "unlock_click", productId })).status).toBe(404);
    expect((await track(cookie, { kind: "achat", productId })).status).toBe(400);
    expect((await track(cookie, { kind: "unlock_click", target: "<script>" })).status).toBe(400);

    expect((await h.call("/api/v1/admin/metrics", { cookie })).status).toBe(404);
    const metrics = await h.call("/api/v1/admin/metrics", {
      cookie: admin.cookie,
      env: { ADMIN_USER_IDS: admin.userId },
    });
    expect(metrics.status).toBe(200);
    const m = metrics.json["metrics"] as {
      products: number;
      payIntentYes: number;
      productsWithLockedClick: number;
      rates: { payIntent: number | null; briefConfirmed: number | null };
    };
    expect(m.products).toBeGreaterThan(0);
    expect(m.payIntentYes).toBeGreaterThanOrEqual(1);
    expect(m.productsWithLockedClick).toBeGreaterThanOrEqual(1);
    expect(m.rates.payIntent).not.toBeNull();
    expect(m.rates.briefConfirmed).toBeGreaterThan(0);
  });
});
