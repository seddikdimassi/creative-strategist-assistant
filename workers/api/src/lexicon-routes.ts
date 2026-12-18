import {
  LEXICON_LIMITS,
  LEXICON_ORIGINS,
  LEXICON_SECTORS,
  LEXICON_STATUSES,
  isLexiconSource,
  reviewTransition,
  tnDerja,
  validateDraft,
  type LexiconDraftError,
  type ReviewError,
} from "@jalgha/language-packs";
import type { Hono } from "hono";
import { z } from "zod";
import { adminUserIds, isAdmin } from "./admin-routes.js";
import type { Env } from "./env.js";
import { fail, isApiError, parseBody, type ApiError, type AppEnv } from "./http.js";
import {
  editEntry,
  getEntry,
  insertEntry,
  listEntries,
  listEvents,
  listRegisters,
  reviewEntry,
} from "./lexicon-store.js";

/**
 * Lexique propriétaire et relecture native. Réservé aux relecteurs (`REVIEWER_USER_IDS`) et aux
 * administrateurs ; les autres comptes reçoivent 404 (le lexique ne se révèle pas).
 */
export const isReviewer = (env: Env, userId: string): boolean =>
  isAdmin(env, userId) || adminUserIds(env.REVIEWER_USER_IDS).has(userId);

const NOT_FOUND: ApiError = { status: 404, code: "not_found", message: "Introuvable." };
const PACK = tnDerja;

const DRAFT_ERRORS: Readonly<Record<LexiconDraftError, string>> = {
  term_required: "L'expression est obligatoire.",
  term_too_long: `Expression trop longue (${LEXICON_LIMITS.term} caractères au plus).`,
  meaning_required: "Le sens en français est obligatoire.",
  meaning_too_long: `Sens trop long (${LEXICON_LIMITS.meaningFr} caractères au plus).`,
  invalid_script: "Écriture inconnue pour ce pack.",
  register_too_long: `Registre trop long (${LEXICON_LIMITS.register} caractères au plus).`,
  unknown_region: "Région inconnue pour ce pack.",
  example_too_long: `Exemple trop long (${LEXICON_LIMITS.example} caractères au plus).`,
  source_required: "Choisissez la source sous licence.",
  unknown_source: "Source inconnue.",
  source_not_client_servable:
    "Cette source ne peut pas alimenter le lexique client (évaluation interne seulement, ou licence inadaptée).",
  source_not_textual: "Seul un corpus de texte peut attester une expression.",
  evidence_required: "Indiquez l'adresse où l'expression a été vue.",
  invalid_evidence_url: "Adresse invalide (http ou https).",
};

const REVIEW_ERRORS: Readonly<Record<ReviewError, string>> = {
  not_reviewable: "Cette entrée ne peut plus recevoir cette action.",
  self_review: "Une autre personne doit valider : on ne valide pas sa propre proposition.",
  note_required: "Indiquez le motif du rejet.",
  note_too_long: `Motif trop long (${LEXICON_LIMITS.note} caractères au plus).`,
};

const draftSchema = z.strictObject({
  term: z.string().max(1000),
  script: z.enum(["arabic", "latin", "arabizi"]),
  meaningFr: z.string().max(2000),
  register: z.string().max(200).nullable(),
  regions: z.array(z.string().max(100)).max(30),
  sector: z.enum(LEXICON_SECTORS),
  example: z.string().max(2000).nullable(),
  origin: z.enum(LEXICON_ORIGINS),
  sourceId: z.string().max(200).nullable(),
  evidenceUrl: z.string().max(4000).nullable(),
});
const editSchema = draftSchema.extend({ baseVersion: z.number().int().positive() });
const reviewSchema = z.strictObject({
  action: z.enum(["validate", "reject"]),
  note: z.string().max(2000).nullable(),
  baseVersion: z.number().int().positive(),
});
const listSchema = z.object({
  status: z.enum(LEXICON_STATUSES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
});
const idSchema = z.uuid();

const DUPLICATE: ApiError = {
  status: 409,
  code: "duplicate",
  message: "Cette expression existe déjà dans le lexique (même écriture).",
};
const VERSION_CONFLICT: ApiError = {
  status: 409,
  code: "version_conflict",
  message: "L'entrée a changé entre-temps. Rechargez la page.",
};

/** Noms des comptes cités (relecteurs), pour afficher « proposé par … ». */
async function namesOf(
  db: D1Database,
  ids: readonly (string | null)[],
): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))].slice(0, 100);
  if (unique.length === 0) return {};
  const { results } = await db
    .prepare(
      `SELECT id, name FROM user WHERE id IN (${unique.map((_, i) => `?${i + 1}`).join(",")})`,
    )
    .bind(...unique)
    .all<{ id: string; name: string }>();
  return Object.fromEntries(results.map((row) => [row.id, row.name]));
}

export function registerLexiconRoutes(app: Hono<AppEnv>): void {
  app.use("/api/v1/lexicon", async (c, next) => {
    if (!isReviewer(c.env, c.get("user").id)) return fail(c, NOT_FOUND);
    await next();
  });
  app.use("/api/v1/lexicon/*", async (c, next) => {
    if (!isReviewer(c.env, c.get("user").id)) return fail(c, NOT_FOUND);
    await next();
  });

  app.get("/api/v1/lexicon", async (c) => {
    const filter = listSchema.safeParse({ status: c.req.query("status"), q: c.req.query("q") });
    if (!filter.success) {
      return fail(c, { status: 400, code: "invalid_request", message: "Filtre invalide." });
    }
    const [entries, registers] = await Promise.all([
      listEntries(c.env.DB, {
        packId: PACK.id,
        ...(filter.data.status ? { status: filter.data.status } : {}),
        ...(filter.data.q ? { query: filter.data.q } : {}),
        limit: 200,
      }),
      listRegisters(c.env.DB, PACK.id),
    ]);
    const people = await namesOf(
      c.env.DB,
      entries.flatMap((entry) => [entry.proposedBy, entry.reviewedBy]),
    );
    return c.json({
      packId: PACK.id,
      entries,
      people,
      options: {
        scripts: PACK.scripts,
        regions: PACK.regions,
        registers,
        sectors: LEXICON_SECTORS,
        // Seules les sources servables aux clients sont proposées.
        sources: PACK.sources
          .filter(isLexiconSource)
          .map((source) => ({ id: source.id, title: source.title })),
      },
    });
  });

  app.post("/api/v1/lexicon", async (c) => {
    const body = await parseBody(c, draftSchema);
    if (isApiError(body)) return fail(c, body);
    const checked = validateDraft(PACK, body);
    if (!checked.ok) {
      return fail(c, { status: 422, code: checked.error, message: DRAFT_ERRORS[checked.error] });
    }
    const id = crypto.randomUUID();
    const result = await insertEntry(c.env.DB, {
      id,
      packId: PACK.id,
      draft: checked.draft,
      normalized: checked.normalized,
      actor: c.get("user").id,
      now: new Date().toISOString(),
    });
    if (result === "duplicate") return fail(c, DUPLICATE);
    return c.json({ entry: await getEntry(c.env.DB, id) }, 201);
  });

  app.patch("/api/v1/lexicon/:id", async (c) => {
    const id = idSchema.safeParse(c.req.param("id"));
    if (!id.success) return fail(c, NOT_FOUND);
    const body = await parseBody(c, editSchema);
    if (isApiError(body)) return fail(c, body);
    const { baseVersion, ...draft } = body;
    const entry = await getEntry(c.env.DB, id.data);
    if (!entry || entry.packId !== PACK.id) return fail(c, NOT_FOUND);
    const checked = validateDraft(PACK, draft);
    if (!checked.ok) {
      return fail(c, { status: 422, code: checked.error, message: DRAFT_ERRORS[checked.error] });
    }
    const result = await editEntry(c.env.DB, {
      id: entry.id,
      baseVersion,
      draft: checked.draft,
      normalized: checked.normalized,
      actor: c.get("user").id,
      now: new Date().toISOString(),
    });
    if (result === "duplicate") return fail(c, DUPLICATE);
    if (result === "version_conflict") return fail(c, VERSION_CONFLICT);
    return c.json({ entry: await getEntry(c.env.DB, entry.id) });
  });

  app.post("/api/v1/lexicon/:id/review", async (c) => {
    const id = idSchema.safeParse(c.req.param("id"));
    if (!id.success) return fail(c, NOT_FOUND);
    const body = await parseBody(c, reviewSchema);
    if (isApiError(body)) return fail(c, body);
    const entry = await getEntry(c.env.DB, id.data);
    if (!entry || entry.packId !== PACK.id) return fail(c, NOT_FOUND);
    if (entry.version !== body.baseVersion) return fail(c, VERSION_CONFLICT);
    const actor = c.get("user").id;
    const transition = reviewTransition(entry, body.action, actor, body.note);
    if (!transition.ok) {
      return fail(c, {
        status: 422,
        code: transition.error,
        message: REVIEW_ERRORS[transition.error],
      });
    }
    const note = body.note?.trim() || null;
    const result = await reviewEntry(c.env.DB, {
      entry,
      baseVersion: body.baseVersion,
      action: body.action,
      status: transition.status,
      note,
      actor,
      now: new Date().toISOString(),
    });
    if (result !== "ok") return fail(c, VERSION_CONFLICT);
    return c.json({ entry: await getEntry(c.env.DB, entry.id) });
  });

  app.get("/api/v1/lexicon/:id/history", async (c) => {
    const id = idSchema.safeParse(c.req.param("id"));
    if (!id.success) return fail(c, NOT_FOUND);
    const entry = await getEntry(c.env.DB, id.data);
    if (!entry || entry.packId !== PACK.id) return fail(c, NOT_FOUND);
    const events = await listEvents(c.env.DB, entry.id);
    return c.json({
      events,
      people: await namesOf(
        c.env.DB,
        events.map((e) => e.actorUserId),
      ),
    });
  });
}
