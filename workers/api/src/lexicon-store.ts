import type {
  LexiconDraft,
  LexiconEntry,
  LexiconStatus,
  ReviewAction,
} from "@jalgha/language-packs";

/** Accès D1 au lexique propriétaire. Les règles métier sont dans @jalgha/language-packs. */

interface EntryRow {
  id: string;
  pack_id: string;
  term: string;
  normalized: string;
  script: LexiconEntry["script"];
  meaning_fr: string;
  register: string | null;
  regions: string;
  sector: LexiconEntry["sector"];
  example: string | null;
  origin: LexiconEntry["origin"];
  source_id: string | null;
  evidence_url: string | null;
  status: LexiconStatus;
  version: number;
  proposed_by: string;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

function parseRegions(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((r): r is string => typeof r === "string") : [];
  } catch {
    return [];
  }
}

const toEntry = (row: EntryRow): LexiconEntry => ({
  id: row.id,
  packId: row.pack_id,
  term: row.term,
  normalized: row.normalized,
  script: row.script,
  meaningFr: row.meaning_fr,
  register: row.register,
  regions: parseRegions(row.regions),
  sector: row.sector,
  example: row.example,
  origin: row.origin,
  sourceId: row.source_id,
  evidenceUrl: row.evidence_url,
  status: row.status,
  version: row.version,
  proposedBy: row.proposed_by,
  reviewedBy: row.reviewed_by,
  reviewNote: row.review_note,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export interface LexiconFilter {
  readonly packId: string;
  readonly status?: LexiconStatus;
  readonly query?: string;
  readonly limit: number;
}

export async function listEntries(db: D1Database, filter: LexiconFilter): Promise<LexiconEntry[]> {
  const like = filter.query ? `%${filter.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const { results } = await db
    .prepare(
      `SELECT * FROM lexicon_entry
        WHERE pack_id = ?1
          AND (?2 IS NULL OR status = ?2)
          AND (?3 IS NULL OR term LIKE ?3 ESCAPE '\\' OR normalized LIKE ?3 ESCAPE '\\'
               OR meaning_fr LIKE ?3 ESCAPE '\\')
        ORDER BY updated_at DESC
        LIMIT ?4`,
    )
    .bind(filter.packId, filter.status ?? null, like, filter.limit)
    .all<EntryRow>();
  return results.map(toEntry);
}

export async function getEntry(db: D1Database, id: string): Promise<LexiconEntry | null> {
  const row = await db
    .prepare("SELECT * FROM lexicon_entry WHERE id = ?1")
    .bind(id)
    .first<EntryRow>();
  return row ? toEntry(row) : null;
}

export async function listRegisters(db: D1Database, packId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT register FROM lexicon_entry
        WHERE pack_id = ?1 AND register IS NOT NULL ORDER BY register LIMIT 100`,
    )
    .bind(packId)
    .all<{ register: string }>();
  return results.map((row) => row.register);
}

const snapshotOf = (draft: LexiconDraft, status: LexiconStatus): string =>
  JSON.stringify({ ...draft, status });

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Error && /UNIQUE constraint failed: lexicon_entry/.test(error.message);

/** Propose une entrée ; `duplicate` si le terme existe déjà (même pack, écriture, forme normalisée). */
export async function insertEntry(
  db: D1Database,
  input: {
    readonly id: string;
    readonly packId: string;
    readonly draft: LexiconDraft;
    readonly normalized: string;
    readonly actor: string;
    readonly now: string;
  },
): Promise<"ok" | "duplicate"> {
  const { id, packId, draft, normalized, actor, now } = input;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO lexicon_entry (id, pack_id, term, normalized, script, meaning_fr, register,
             regions, sector, example, origin, source_id, evidence_url, status, version,
             proposed_by, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'proposed', 1, ?14, ?15, ?15)`,
        )
        .bind(
          id,
          packId,
          draft.term,
          normalized,
          draft.script,
          draft.meaningFr,
          draft.register,
          JSON.stringify(draft.regions),
          draft.sector,
          draft.example,
          draft.origin,
          draft.sourceId,
          draft.evidenceUrl,
          actor,
          now,
        ),
      db
        .prepare(
          `INSERT INTO lexicon_event (id, entry_id, action, actor_user_id, version, note, snapshot, created_at)
           VALUES (?1, ?2, 'propose', ?3, 1, NULL, ?4, ?5)`,
        )
        .bind(crypto.randomUUID(), id, actor, snapshotOf(draft, "proposed"), now),
    ]);
    return "ok";
  } catch (error) {
    if (isUniqueViolation(error)) return "duplicate";
    throw error;
  }
}

/**
 * Écrit une action (modification ou relecture) si l'entrée est encore à la version `baseVersion`.
 * L'historique et l'entrée changent dans la même transaction ; l'unicité (entrée, version) de
 * l'historique garantit qu'une seule action passe par version.
 */
async function applyChange(
  db: D1Database,
  input: {
    readonly id: string;
    readonly baseVersion: number;
    readonly action: "edit" | ReviewAction;
    readonly actor: string;
    readonly note: string | null;
    readonly snapshot: string;
    readonly now: string;
    readonly update: D1PreparedStatement;
  },
): Promise<"ok" | "version_conflict" | "duplicate"> {
  const { id, baseVersion, action, actor, note, snapshot, now, update } = input;
  try {
    const [, updated] = await db.batch([
      db
        .prepare(
          `INSERT INTO lexicon_event (id, entry_id, action, actor_user_id, version, note, snapshot, created_at)
           SELECT ?1, ?2, ?3, ?4, ?5 + 1, ?6, ?7, ?8
            WHERE EXISTS (SELECT 1 FROM lexicon_entry WHERE id = ?2 AND version = ?5)`,
        )
        .bind(crypto.randomUUID(), id, action, actor, baseVersion, note, snapshot, now),
      update,
    ]);
    return updated?.meta.changes === 1 ? "ok" : "version_conflict";
  } catch (error) {
    if (isUniqueViolation(error)) return "duplicate";
    throw error;
  }
}

/** Modifie une entrée : elle redevient `proposed` et devra être relue. */
export function editEntry(
  db: D1Database,
  input: {
    readonly id: string;
    readonly baseVersion: number;
    readonly draft: LexiconDraft;
    readonly normalized: string;
    readonly actor: string;
    readonly now: string;
  },
): Promise<"ok" | "version_conflict" | "duplicate"> {
  const { id, baseVersion, draft, normalized, actor, now } = input;
  return applyChange(db, {
    id,
    baseVersion,
    action: "edit",
    actor,
    note: null,
    snapshot: snapshotOf(draft, "proposed"),
    now,
    update: db
      .prepare(
        `UPDATE lexicon_entry
            SET term = ?3, normalized = ?4, script = ?5, meaning_fr = ?6, register = ?7, regions = ?8,
                sector = ?9, example = ?10, origin = ?11, source_id = ?12, evidence_url = ?13,
                status = 'proposed', reviewed_by = NULL, review_note = NULL,
                version = version + 1, updated_at = ?14
          WHERE id = ?1 AND version = ?2`,
      )
      .bind(
        id,
        baseVersion,
        draft.term,
        normalized,
        draft.script,
        draft.meaningFr,
        draft.register,
        JSON.stringify(draft.regions),
        draft.sector,
        draft.example,
        draft.origin,
        draft.sourceId,
        draft.evidenceUrl,
        now,
      ),
  });
}

/** Valide ou rejette une entrée (la transition est vérifiée avant par reviewTransition). */
export function reviewEntry(
  db: D1Database,
  input: {
    readonly entry: LexiconEntry;
    readonly baseVersion: number;
    readonly action: ReviewAction;
    readonly status: LexiconStatus;
    readonly note: string | null;
    readonly actor: string;
    readonly now: string;
  },
): Promise<"ok" | "version_conflict" | "duplicate"> {
  const { entry, baseVersion, action, status, note, actor, now } = input;
  return applyChange(db, {
    id: entry.id,
    baseVersion,
    action,
    actor,
    note,
    snapshot: snapshotOf(entry, status),
    now,
    update: db
      .prepare(
        `UPDATE lexicon_entry
            SET status = ?3, reviewed_by = ?4, review_note = ?5, version = version + 1, updated_at = ?6
          WHERE id = ?1 AND version = ?2`,
      )
      .bind(entry.id, baseVersion, status, actor, note, now),
  });
}

export interface LexiconEvent {
  readonly action: "propose" | "edit" | ReviewAction;
  readonly actorUserId: string;
  readonly version: number;
  readonly note: string | null;
  readonly createdAt: string;
}

export async function listEvents(db: D1Database, entryId: string): Promise<LexiconEvent[]> {
  const { results } = await db
    .prepare(
      `SELECT action, actor_user_id, version, note, created_at FROM lexicon_event
        WHERE entry_id = ?1 ORDER BY version`,
    )
    .bind(entryId)
    .all<{
      action: LexiconEvent["action"];
      actor_user_id: string;
      version: number;
      note: string | null;
      created_at: string;
    }>();
  return results.map((row) => ({
    action: row.action,
    actorUserId: row.actor_user_id,
    version: row.version,
    note: row.note,
    createdAt: row.created_at,
  }));
}

/** Entrées validées d'un pack, les plus récentes d'abord (filtrées ensuite par clientTerms). */
export async function validatedEntries(
  db: D1Database,
  packId: string,
  limit: number,
): Promise<LexiconEntry[]> {
  return listEntries(db, { packId, status: "validated", limit });
}
