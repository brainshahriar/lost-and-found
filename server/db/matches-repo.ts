import type {
  AdminMatchRecord,
  DecisionSource,
  ItemStatus,
  MatchRecord,
  MatchStatus,
} from "../../shared/api";
import { execute, isUuid, query, queryOne } from "./postgres";

export interface MatchRow {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  score: number;
  /** JSONB — node-postgres parses it, so this is already an array. */
  reasons: string[];
  status: MatchStatus;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  decision_source: DecisionSource | null;
  // Joined columns
  lost_item_title: string;
  lost_item_status: ItemStatus;
  lost_item_created_at: string;
  lost_owner_id: string;
  lost_owner_name: string;
  lost_owner_email: string;
  found_item_title: string;
  found_item_status: ItemStatus;
  found_owner_id: string;
  found_owner_name: string;
  found_owner_email: string;
  decided_by_name: string | null;
}

/**
 * A match is only meaningful alongside both items and both reporters, so every
 * read resolves the full picture in one query.
 */
const SELECT_MATCH = `
  SELECT m.*,
         li.title       AS lost_item_title,
         li.status      AS lost_item_status,
         li.created_at  AS lost_item_created_at,
         li.reported_by AS lost_owner_id,
         lu.full_name   AS lost_owner_name,
         lu.email       AS lost_owner_email,
         fi.title       AS found_item_title,
         fi.status      AS found_item_status,
         fi.reported_by AS found_owner_id,
         fu.full_name   AS found_owner_name,
         fu.email       AS found_owner_email,
         du.full_name   AS decided_by_name
  FROM matches m
  JOIN items li ON li.id = m.lost_item_id
  JOIN users lu ON lu.id = li.reported_by
  JOIN items fi ON fi.id = m.found_item_id
  JOIN users fu ON fu.id = fi.reported_by
  LEFT JOIN users du ON du.id = m.decided_by
`;

/**
 * Map a row to the API shape.
 *
 * `counterpartEmail` is the other party's address and is only filled in once the
 * match is confirmed — that confirmation is what authorises the two students to
 * contact each other.
 */
export function toMatchRecord(row: MatchRow, viewerId?: string): MatchRecord {
  const record: MatchRecord = {
    id: row.id,
    lostItemId: row.lost_item_id,
    foundItemId: row.found_item_id,
    lostItemTitle: row.lost_item_title,
    foundItemTitle: row.found_item_title,
    lostItemOwner: row.lost_owner_name,
    foundItemOwner: row.found_owner_name,
    score: row.score,
    reasons: row.reasons,
    status: row.status,
    createdAt: row.created_at,
  };

  if (row.status === "confirmed" && viewerId) {
    if (row.lost_owner_id === viewerId) {
      record.counterpartEmail = row.found_owner_email;
    } else if (row.found_owner_id === viewerId) {
      record.counterpartEmail = row.lost_owner_email;
    }
  }

  return record;
}

/** Admins see both parties' emails and the decision trail. */
export function toAdminMatchRecord(row: MatchRow): AdminMatchRecord {
  return {
    ...toMatchRecord(row),
    lostItemStatus: row.lost_item_status,
    foundItemStatus: row.found_item_status,
    lostOwnerEmail: row.lost_owner_email,
    foundOwnerEmail: row.found_owner_email,
    decidedAt: row.decided_at,
    decidedByName: row.decided_by_name,
    decisionSource: row.decision_source,
  };
}

export async function findMatchById(id: string): Promise<MatchRow | undefined> {
  if (!isUuid(id)) return undefined;
  return queryOne<MatchRow>(`${SELECT_MATCH} WHERE m.id = $1`, [id]);
}

/**
 * Locks a match and both of its items for the rest of the current transaction,
 * then returns the fresh row. Must be called inside withTransaction().
 *
 * The two items are always locked in id order, and before the match row. Every
 * code path that changes a match's outcome goes through here, so two students
 * confirming overlapping matches at the same instant queue up instead of
 * deadlocking — and the second one sees the first one's result.
 */
export async function lockMatchForDecision(
  id: string,
): Promise<MatchRow | undefined> {
  if (!isUuid(id)) return undefined;

  const ref = await queryOne<{ lost_item_id: string; found_item_id: string }>(
    "SELECT lost_item_id, found_item_id FROM matches WHERE id = $1",
    [id],
  );
  if (!ref) return undefined;

  await query(
    "SELECT id FROM items WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE",
    [[ref.lost_item_id, ref.found_item_id]],
  );
  await query("SELECT id FROM matches WHERE id = $1 FOR UPDATE", [id]);

  return findMatchById(id);
}

/** Every match touching an item the user reported, strongest first. */
export async function listMatchesForUser(userId: string): Promise<MatchRow[]> {
  return query<MatchRow>(
    `${SELECT_MATCH}
     WHERE li.reported_by = $1 OR fi.reported_by = $1
     ORDER BY m.score DESC, m.created_at DESC`,
    [userId],
  );
}

export async function listMatchesForItem(itemId: string): Promise<MatchRow[]> {
  return query<MatchRow>(
    `${SELECT_MATCH}
     WHERE m.lost_item_id = $1 OR m.found_item_id = $1
     ORDER BY m.score DESC`,
    [itemId],
  );
}

/**
 * Insert a match, relying on the UNIQUE (lost_item_id, found_item_id) constraint
 * to swallow duplicates. Returns the new row, or undefined if the pair already
 * had a match recorded.
 */
export async function insertMatch(input: {
  lostItemId: string;
  foundItemId: string;
  score: number;
  reasons: string[];
}): Promise<MatchRow | undefined> {
  const inserted = await queryOne<{ id: string }>(
    `INSERT INTO matches (lost_item_id, found_item_id, score, reasons, status)
     VALUES ($1, $2, $3, $4::jsonb, 'pending')
     ON CONFLICT (lost_item_id, found_item_id) DO NOTHING
     RETURNING id`,
    // Stringified on purpose: node-postgres would otherwise send a JS array as
    // a Postgres ARRAY literal, not as JSON.
    [
      input.lostItemId,
      input.foundItemId,
      input.score,
      JSON.stringify(input.reasons),
    ],
  );

  return inserted ? findMatchById(inserted.id) : undefined;
}

/**
 * Records a decision and who made it (a report owner or an admin). Resetting to
 * pending clears the trail.
 */
export async function updateMatchStatus(
  id: string,
  status: MatchStatus,
  decidedBy: string,
  source: "owner" | "admin",
): Promise<void> {
  if (status === "pending") {
    await execute(
      `UPDATE matches
       SET status = 'pending', decided_at = NULL, decided_by = NULL, decision_source = NULL
       WHERE id = $1`,
      [id],
    );
    return;
  }
  await execute(
    `UPDATE matches
     SET status = $1, decided_at = now(), decided_by = $2, decision_source = $3
     WHERE id = $4`,
    [status, decidedBy, source, id],
  );
}

/**
 * Once an item has been handed back, its other suggestions can never happen.
 * Closes them as rejected, marked as a system decision, so nobody can later
 * "confirm" a second owner for the same item.
 */
export async function rejectOtherPendingMatches(
  matchId: string,
  itemIds: string[],
): Promise<MatchRow[]> {
  const closed = await query<{ id: string }>(
    `UPDATE matches
     SET status = 'rejected', decided_at = now(), decided_by = NULL, decision_source = 'system'
     WHERE status = 'pending' AND id <> $1
       AND (lost_item_id = ANY($2::uuid[]) OR found_item_id = ANY($2::uuid[]))
     RETURNING id`,
    [matchId, itemIds],
  );
  const rows: MatchRow[] = [];
  for (const { id } of closed) {
    const row = await findMatchById(id);
    if (row) rows.push(row);
  }
  return rows;
}

/** True when the user reported either side of the match. */
export function userOwnsMatch(row: MatchRow, userId: string): boolean {
  return row.lost_owner_id === userId || row.found_owner_id === userId;
}

export async function countPendingMatchesForUser(
  userId: string,
): Promise<number> {
  const row = await queryOne<{ count: number }>(
    `SELECT COUNT(*)::int AS count
     FROM matches m
     JOIN items li ON li.id = m.lost_item_id
     JOIN items fi ON fi.id = m.found_item_id
     WHERE m.status = 'pending' AND (li.reported_by = $1 OR fi.reported_by = $1)`,
    [userId],
  );
  return row?.count ?? 0;
}

// ─── Admin ───────────────────────────────────────────────────

export async function listMatchesForAdmin(params: {
  status?: MatchStatus;
  minScore?: number;
  q?: string;
  limit: number;
  offset: number;
}): Promise<{ rows: MatchRow[]; total: number }> {
  const where: string[] = [];
  const values: unknown[] = [];

  if (params.status) {
    values.push(params.status);
    where.push(`m.status = $${values.length}`);
  }
  if (params.minScore !== undefined) {
    values.push(params.minScore);
    where.push(`m.score >= $${values.length}`);
  }
  if (params.q) {
    values.push(`%${params.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const n = `$${values.length}`;
    where.push(
      `(li.title ILIKE ${n} OR fi.title ILIKE ${n} OR lu.full_name ILIKE ${n} OR fu.full_name ILIKE ${n})`,
    );
  }

  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const totalRow = await queryOne<{ count: number }>(
    `SELECT COUNT(*)::int AS count
     FROM matches m
     JOIN items li ON li.id = m.lost_item_id
     JOIN users lu ON lu.id = li.reported_by
     JOIN items fi ON fi.id = m.found_item_id
     JOIN users fu ON fu.id = fi.reported_by
     ${clause}`,
    values,
  );

  const rows = await query<MatchRow>(
    `${SELECT_MATCH} ${clause}
     ORDER BY m.created_at DESC, m.score DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, params.limit, params.offset],
  );

  return { rows, total: totalRow?.count ?? 0 };
}

/** Every match with its decision, oldest first — the dataset behind the CSV export. */
export async function listAllMatchesForExport(): Promise<MatchRow[]> {
  return query<MatchRow>(`${SELECT_MATCH} ORDER BY m.created_at`);
}
