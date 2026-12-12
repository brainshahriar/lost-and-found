import type { NotificationRecord, NotificationType } from "../../shared/api";
import { execute, isUuid, query, queryOne } from "./postgres";

interface NotificationRow {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  email_status: "pending" | "sent" | "skipped" | "failed";
  email_attempts: number;
  created_at: string;
}

export function toNotificationRecord(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    read: row.read_at !== null,
    createdAt: row.created_at,
  };
}

/**
 * Stores a notification. `emailWanted` is whether the server can send email at
 * all; the row is only queued for email when the recipient also has email
 * notifications switched on and an active account.
 *
 * Runs on the caller's transaction (if any), so a notification about a change
 * is committed — or rolled back — together with that change.
 */
export async function insertNotification(
  userId: string,
  input: {
    type: NotificationType;
    title: string;
    body: string;
    link?: string | null;
  },
  emailWanted: boolean,
): Promise<void> {
  await query(
    `INSERT INTO notifications (user_id, type, title, body, link, email_status)
     SELECT u.id, $2, $3, $4, $5,
            CASE WHEN $6::boolean AND u.email_notifications AND u.status = 'active'
                 THEN 'pending' ELSE 'skipped' END
     FROM users u
     WHERE u.id = $1`,
    [
      userId,
      input.type,
      input.title,
      input.body,
      input.link ?? null,
      emailWanted,
    ],
  );
}

export async function listNotifications(
  userId: string,
  limit: number,
  offset: number,
): Promise<{ rows: NotificationRecord[]; total: number; unread: number }> {
  const counts = await queryOne<{ total: number; unread: number }>(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE read_at IS NULL)::int AS unread
     FROM notifications WHERE user_id = $1`,
    [userId],
  );
  const rows = await query<NotificationRow>(
    `SELECT * FROM notifications WHERE user_id = $1
     ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  return {
    rows: rows.map(toNotificationRecord),
    total: counts?.total ?? 0,
    unread: counts?.unread ?? 0,
  };
}

export async function countUnread(userId: string): Promise<number> {
  const row = await queryOne<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL",
    [userId],
  );
  return row?.count ?? 0;
}

/** Marks one of the user's own notifications read. False if it is not theirs. */
export async function markNotificationRead(
  userId: string,
  id: string,
): Promise<boolean> {
  if (!isUuid(id)) return false;
  const changed = await execute(
    "UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2",
    [id, userId],
  );
  return changed > 0;
}

export async function markAllNotificationsRead(
  userId: string,
): Promise<number> {
  return execute(
    "UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL",
    [userId],
  );
}

// ─── Email outbox ────────────────────────────────────────────

export const MAX_EMAIL_ATTEMPTS = 3;

export interface PendingEmail {
  id: string;
  title: string;
  body: string;
  link: string | null;
  email: string;
  full_name: string;
  email_attempts: number;
}

/**
 * Claims up to `limit` queued emails and counts the attempt.
 *
 * FOR UPDATE SKIP LOCKED means two server instances (or two overlapping
 * dispatch runs) never claim the same row, so nobody is emailed twice.
 */
export async function claimPendingEmails(
  limit: number,
): Promise<PendingEmail[]> {
  return query<PendingEmail>(
    `UPDATE notifications n
     SET email_attempts = n.email_attempts + 1
     FROM users u
     WHERE u.id = n.user_id
       AND n.id IN (
         SELECT id FROM notifications
         WHERE email_status = 'pending' AND email_attempts < $2
         ORDER BY created_at
         LIMIT $1
         FOR UPDATE SKIP LOCKED
       )
     RETURNING n.id, n.title, n.body, n.link, n.email_attempts, u.email, u.full_name`,
    [limit, MAX_EMAIL_ATTEMPTS],
  );
}

/** Records the outcome. A failure stays queued until it has used every attempt. */
export async function recordEmailResult(
  id: string,
  sent: boolean,
  attempts: number,
): Promise<void> {
  const status = sent
    ? "sent"
    : attempts >= MAX_EMAIL_ATTEMPTS
      ? "failed"
      : "pending";
  await execute("UPDATE notifications SET email_status = $1 WHERE id = $2", [
    status,
    id,
  ]);
}

export async function countPendingEmails(): Promise<number> {
  const row = await queryOne<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM notifications WHERE email_status = 'pending'",
  );
  return row?.count ?? 0;
}
