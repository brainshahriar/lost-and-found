import type {
  AdminItemRecord,
  ItemRecord,
  ItemSearchParams,
  ItemStats,
  ItemStatus,
  ItemType,
} from "../../shared/api";
import { execute, isUuid, query, queryOne } from "./postgres";
import { escapeLike } from "./users-repo";

export interface ItemRow {
  id: string;
  type: ItemType;
  status: ItemStatus;
  title: string;
  description: string;
  category: string;
  location: string;
  date: string; // 'YYYY-MM-DD' — see the DATE type parser in postgres.ts
  contact_email: string;
  contact_phone: string | null;
  reported_by: string;
  created_at: string;
  updated_at: string;
  /** Joined from users.full_name. */
  reported_by_name: string;
  /** The report's photo ids, cover first (never the bytes); null when none. */
  photos: { id: string }[] | null;
}

/**
 * Photo ids for one report, in order, as a JSON array — a subquery rather than
 * a join, so a report with four photos is still one row.
 */
const PHOTO_IDS = `
  (SELECT json_agg(json_build_object('id', p.id) ORDER BY p.position)
   FROM item_photos p WHERE p.item_id = i.id) AS photos
`;

/** Every read joins the reporter so the UI can show who posted an item. */
const SELECT_ITEM = `
  SELECT i.*, u.full_name AS reported_by_name, ${PHOTO_IDS}
  FROM items i
  JOIN users u ON u.id = i.reported_by
`;

/** A photo never changes once stored (edits add new ids), so its URL is permanent. */
export function photoUrl(photoId: string): string {
  return `/api/photos/${photoId}`;
}

/**
 * Map a row to the API shape.
 *
 * Contact details are only included when `includeContact` is true, which the
 * routes set for signed-in requests. Guests browsing the public feed never
 * receive another student's email or phone number.
 */
export function toItemRecord(
  row: ItemRow,
  includeContact: boolean,
): ItemRecord {
  const record: ItemRecord = {
    id: row.id,
    type: row.type,
    status: row.status,
    title: row.title,
    description: row.description,
    category: row.category as ItemRecord["category"],
    location: row.location,
    date: row.date,
    reportedBy: row.reported_by,
    reportedByName: row.reported_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    photos: (row.photos ?? []).map((photo) => ({
      id: photo.id,
      url: photoUrl(photo.id),
    })),
  };

  if (includeContact) {
    record.contactEmail = row.contact_email;
    if (row.contact_phone) record.contactPhone = row.contact_phone;
  }

  if (record.photos.length > 0) record.photoUrl = record.photos[0].url;

  return record;
}

export async function findItemById(id: string): Promise<ItemRow | undefined> {
  if (!isUuid(id)) return undefined;
  return queryOne<ItemRow>(`${SELECT_ITEM} WHERE i.id = $1`, [id]);
}

/** Builds the WHERE clause shared by the public feed and the admin table. */
function itemFilters(params: ItemSearchParams): {
  clause: string;
  values: unknown[];
} {
  const where: string[] = [];
  const values: unknown[] = [];
  const add = (sql: (n: string) => string, value: unknown) => {
    values.push(value);
    where.push(sql(`$${values.length}`));
  };

  if (params.q) {
    // ILIKE = case-insensitive LIKE, so "WALLET" finds "wallet".
    add(
      (n) =>
        `(i.title ILIKE ${n} OR i.description ILIKE ${n} OR i.location ILIKE ${n})`,
      `%${escapeLike(params.q)}%`,
    );
  }
  if (params.type) add((n) => `i.type = ${n}`, params.type);
  if (params.category) add((n) => `i.category = ${n}`, params.category);
  if (params.status) add((n) => `i.status = ${n}`, params.status);
  if (params.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(params.dateFrom)) {
    add((n) => `i.date >= ${n}::date`, params.dateFrom);
  }
  if (params.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)) {
    add((n) => `i.date <= ${n}::date`, params.dateTo);
  }

  return { clause: where.length ? `WHERE ${where.join(" AND ")}` : "", values };
}

function pageWindow(params: ItemSearchParams): {
  limit: number;
  offset: number;
} {
  const limit = Math.min(Math.max(params.limit ?? 24, 1), 100);
  const page = Math.max(params.page ?? 1, 1);
  return { limit, offset: (page - 1) * limit };
}

/** Search, filter and paginate the item feed. Returns the page plus the unpaged total. */
export async function listItems(
  params: ItemSearchParams,
): Promise<{ rows: ItemRow[]; total: number }> {
  const { clause, values } = itemFilters(params);
  const { limit, offset } = pageWindow(params);

  const totalRow = await queryOne<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM items i ${clause}`,
    values,
  );

  const rows = await query<ItemRow>(
    `${SELECT_ITEM} ${clause}
     ORDER BY i.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset],
  );

  return { rows, total: totalRow?.count ?? 0 };
}

export async function listItemsByUser(userId: string): Promise<ItemRow[]> {
  return query<ItemRow>(
    `${SELECT_ITEM} WHERE i.reported_by = $1 ORDER BY i.created_at DESC`,
    [userId],
  );
}

/** Open items of the opposite type — the candidate pool the matcher scores against. */
export async function listMatchCandidates(
  oppositeType: ItemType,
): Promise<ItemRow[]> {
  return query<ItemRow>(
    `${SELECT_ITEM} WHERE i.type = $1 AND i.status <> 'resolved'`,
    [oppositeType],
  );
}

/** Every open report — used by the admin "re-run matcher" action. */
export async function listOpenItemIds(): Promise<string[]> {
  const rows = await query<{ id: string }>(
    "SELECT id FROM items WHERE status <> 'resolved' ORDER BY created_at",
  );
  return rows.map((row) => row.id);
}

export async function insertItem(input: {
  type: ItemType;
  title: string;
  description: string;
  category: string;
  location: string;
  date: string;
  contactEmail: string;
  contactPhone?: string;
  reportedBy: string;
  /** Only the demo seed sets this, to spread sample reports over past weeks. */
  createdAt?: string;
}): Promise<ItemRow> {
  const inserted = await queryOne<{ id: string }>(
    `INSERT INTO items (
       type, status, title, description, category, location, date,
       contact_email, contact_phone, reported_by, created_at, updated_at
     ) VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9,
               COALESCE($10::timestamptz, now()), COALESCE($10::timestamptz, now()))
     RETURNING id`,
    [
      // $1 is bound twice: an open item's status mirrors its type until a match resolves it.
      input.type,
      input.title.trim(),
      input.description.trim(),
      input.category,
      input.location.trim(),
      input.date,
      input.contactEmail,
      input.contactPhone ?? null,
      input.reportedBy,
      input.createdAt ?? null,
    ],
  );

  return (await findItemById(inserted!.id))!;
}

// ─── Photos ──────────────────────────────────────────────────

/** A photo to keep (by id, possibly at a new position) or a new one to store. */
export type PhotoEntry = { keepId: string } | { mime: string; data: Buffer };

export async function listItemPhotoIds(itemId: string): Promise<string[]> {
  const rows = await query<{ id: string }>(
    "SELECT id FROM item_photos WHERE item_id = $1 ORDER BY position",
    [itemId],
  );
  return rows.map((row) => row.id);
}

/**
 * Makes the report's photos exactly `entries`, in that order: kept photos move
 * to their new position, new ones are stored, anything not listed is deleted.
 * Call inside a transaction — the (item, position) uniqueness is checked at
 * commit, which is what lets two photos swap places.
 */
export async function replaceItemPhotos(
  itemId: string,
  entries: PhotoEntry[],
): Promise<void> {
  const keep = entries.flatMap((entry) =>
    "keepId" in entry ? [entry.keepId] : [],
  );
  await execute(
    "DELETE FROM item_photos WHERE item_id = $1 AND NOT (id = ANY($2::uuid[]))",
    [itemId, keep],
  );

  for (const [position, entry] of entries.entries()) {
    if ("keepId" in entry) {
      await execute(
        "UPDATE item_photos SET position = $1 WHERE id = $2 AND item_id = $3",
        [position, entry.keepId, itemId],
      );
    } else {
      await execute(
        `INSERT INTO item_photos (item_id, mime_type, data, position, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [itemId, entry.mime, entry.data, position],
      );
    }
  }
}

export async function getPhoto(
  photoId: string,
): Promise<{ mime_type: string; data: Buffer } | undefined> {
  if (!isUuid(photoId)) return undefined;
  return queryOne<{ mime_type: string; data: Buffer }>(
    "SELECT mime_type, data FROM item_photos WHERE id = $1",
    [photoId],
  );
}

/** The cover photo — kept for the older /api/items/:id/photo address. */
export async function getItemPhoto(
  itemId: string,
): Promise<{ mime_type: string; data: Buffer } | undefined> {
  if (!isUuid(itemId)) return undefined;
  return queryOne<{ mime_type: string; data: Buffer }>(
    "SELECT mime_type, data FROM item_photos WHERE item_id = $1 ORDER BY position LIMIT 1",
    [itemId],
  );
}

/**
 * Updates the editable fields of a report the caller already confirmed belongs
 * to the requesting user. Type and status are deliberately not editable here —
 * flipping "lost" to "found" is really a new report, and status changes only
 * through the match-confirmation flow in match-service.ts.
 */
export async function updateItem(
  id: string,
  input: {
    title: string;
    description: string;
    category: string;
    location: string;
    date: string;
    contactPhone?: string;
  },
): Promise<ItemRow> {
  await execute(
    `UPDATE items
     SET title = $1, description = $2, category = $3, location = $4, date = $5,
         contact_phone = $6, updated_at = now()
     WHERE id = $7`,
    [
      input.title.trim(),
      input.description.trim(),
      input.category,
      input.location.trim(),
      input.date,
      input.contactPhone ?? null,
      id,
    ],
  );

  return (await findItemById(id))!;
}

export async function updateItemStatus(
  id: string,
  status: ItemStatus,
): Promise<void> {
  await execute(
    "UPDATE items SET status = $1, updated_at = now() WHERE id = $2",
    [status, id],
  );
}

/**
 * Puts resolved reports back in the feed (status = type) — but only those no
 * confirmed match still holds closed. Used when an admin reverses a decision.
 */
export async function reopenItemsWithoutConfirmedMatch(
  ids: string[],
): Promise<void> {
  await execute(
    `UPDATE items i
     SET status = i.type, updated_at = now()
     WHERE i.id = ANY($1::uuid[])
       AND i.status = 'resolved'
       AND NOT EXISTS (
         SELECT 1 FROM matches m
         WHERE m.status = 'confirmed' AND (m.lost_item_id = i.id OR m.found_item_id = i.id)
       )`,
    [ids],
  );
}

/** Deletes an item only if it belongs to `userId`. Returns true when a row was removed. */
export async function deleteItemOwnedBy(
  id: string,
  userId: string,
): Promise<boolean> {
  return (
    (await execute("DELETE FROM items WHERE id = $1 AND reported_by = $2", [
      id,
      userId,
    ])) > 0
  );
}

/** Admin moderation: deletes any report. Its matches go with it (ON DELETE CASCADE). */
export async function deleteItem(id: string): Promise<boolean> {
  return (await execute("DELETE FROM items WHERE id = $1", [id])) > 0;
}

export async function getItemStats(): Promise<ItemStats> {
  const row = await queryOne<ItemStats>(
    `SELECT
       COUNT(*)::int                                       AS total,
       COUNT(*) FILTER (WHERE status = 'lost')::int        AS lost,
       COUNT(*) FILTER (WHERE status = 'found')::int       AS found,
       COUNT(*) FILTER (WHERE status = 'resolved')::int    AS resolved
     FROM items`,
  );
  return row ?? { total: 0, lost: 0, found: 0, resolved: 0 };
}

export async function countItems(): Promise<number> {
  const row = await queryOne<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM items",
  );
  return row?.count ?? 0;
}

// ─── Admin ───────────────────────────────────────────────────

interface AdminItemRow extends ItemRow {
  reporter_email: string;
  match_count: number;
}

export function toAdminItemRecord(row: AdminItemRow): AdminItemRecord {
  return {
    ...toItemRecord(row, true),
    reporterEmail: row.reporter_email,
    matchCount: row.match_count,
  };
}

export async function listItemsForAdmin(
  params: ItemSearchParams,
): Promise<{ rows: AdminItemRow[]; total: number }> {
  const { clause, values } = itemFilters(params);
  const { limit, offset } = pageWindow(params);

  const totalRow = await queryOne<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM items i ${clause}`,
    values,
  );

  const rows = await query<AdminItemRow>(
    `SELECT i.*, u.full_name AS reported_by_name, u.email AS reporter_email,
            ${PHOTO_IDS},
            (SELECT COUNT(*)::int FROM matches m
             WHERE m.lost_item_id = i.id OR m.found_item_id = i.id) AS match_count
     FROM items i
     JOIN users u ON u.id = i.reported_by
     ${clause}
     ORDER BY i.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset],
  );

  return { rows, total: totalRow?.count ?? 0 };
}
