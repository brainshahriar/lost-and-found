import {
  ITEM_CATEGORIES,
  type AdminActionRecord,
  type AdminOverview,
  type AdminTargetType,
  type CategoryBreakdown,
  type DailyReportCount,
  type ItemCategory,
  type ScoreBand,
} from "../../shared/api";
import { MATCH_THRESHOLD } from "../lib/matching";
import { getItemStats } from "./items-repo";
import { query, queryOne } from "./postgres";

/**
 * Read-only statistics for the admin dashboard, plus the audit log.
 *
 * Day boundaries are computed in REPORTING_TIMEZONE (default Asia/Dhaka) so a
 * report filed at 1 a.m. on campus lands on the right day in the chart.
 */
const REPORTING_TIMEZONE =
  process.env.REPORTING_TIMEZONE?.trim() || "Asia/Dhaka";

/** How many days the "reports per day" chart covers. */
const DAILY_WINDOW_DAYS = 30;

// ─── Audit log ───────────────────────────────────────────────

interface AdminActionRow {
  id: string;
  admin_email: string;
  action: string;
  target_type: AdminTargetType;
  target_id: string | null;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

function toAdminActionRecord(row: AdminActionRow): AdminActionRecord {
  return {
    id: row.id,
    adminEmail: row.admin_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    summary: row.summary,
    details: row.details,
    createdAt: row.created_at,
  };
}

/** Call inside the same transaction as the change it records. */
export async function logAdminAction(entry: {
  adminId: string;
  adminEmail: string;
  action: string;
  targetType: AdminTargetType;
  targetId?: string | null;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  await query(
    `INSERT INTO admin_actions (admin_id, admin_email, action, target_type, target_id, summary, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      entry.adminId,
      entry.adminEmail,
      entry.action,
      entry.targetType,
      entry.targetId ?? null,
      entry.summary,
      JSON.stringify(entry.details ?? {}),
    ],
  );
}

export async function listAdminActions(params: {
  limit: number;
  offset: number;
}): Promise<{ rows: AdminActionRecord[]; total: number }> {
  const totalRow = await queryOne<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM admin_actions",
  );
  const rows = await query<AdminActionRow>(
    `SELECT * FROM admin_actions ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    [params.limit, params.offset],
  );
  return { rows: rows.map(toAdminActionRecord), total: totalRow?.count ?? 0 };
}

// ─── Overview ────────────────────────────────────────────────

/** Ten-point bands from the threshold up, e.g. 20–29 … 90–100. */
function scoreBandLabel(lower: number): string {
  return lower >= 90 ? "90–100" : `${lower}–${lower + 9}`;
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const [
    users,
    itemStats,
    itemsRecent,
    matches,
    daily,
    categories,
    bands,
    dbSize,
    recent,
  ] = await Promise.all([
    queryOne<{
      total: number;
      admins: number;
      suspended: number;
      google_linked: number;
      new_last_7_days: number;
    }>(`
        SELECT COUNT(*)::int                                                 AS total,
               COUNT(*) FILTER (WHERE role = 'admin')::int                  AS admins,
               COUNT(*) FILTER (WHERE status = 'suspended')::int            AS suspended,
               COUNT(*) FILTER (WHERE google_id IS NOT NULL)::int           AS google_linked,
               COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new_last_7_days
        FROM users
      `),
    getItemStats(),
    queryOne<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM items WHERE created_at > now() - interval '7 days'",
    ),
    queryOne<{
      total: number;
      pending: number;
      confirmed: number;
      rejected: number;
      avg_confirmed: number | null;
      avg_rejected: number | null;
      avg_hours_to_recovery: number | null;
    }>(`
        SELECT COUNT(*)::int                                          AS total,
               COUNT(*) FILTER (WHERE m.status = 'pending')::int      AS pending,
               COUNT(*) FILTER (WHERE m.status = 'confirmed')::int    AS confirmed,
               COUNT(*) FILTER (WHERE m.status = 'rejected')::int     AS rejected,
               ROUND(AVG(m.score) FILTER (WHERE m.status = 'confirmed'), 1)::float AS avg_confirmed,
               -- System-closed suggestions were never judged by a person, so they
               -- would skew what "rejected" says about the algorithm.
               ROUND(AVG(m.score) FILTER (WHERE m.status = 'rejected'
                 AND m.decision_source IS DISTINCT FROM 'system'), 1)::float AS avg_rejected,
               ROUND((AVG(EXTRACT(EPOCH FROM (m.decided_at - li.created_at)) / 3600)
                 FILTER (WHERE m.status = 'confirmed' AND m.decided_at IS NOT NULL))::numeric, 1)::float
                                                                      AS avg_hours_to_recovery
        FROM matches m
        JOIN items li ON li.id = m.lost_item_id
      `),
    // generate_series fills in zero for days with no reports, so the chart has
    // no gaps.
    query<DailyReportCount>(
      `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
                COUNT(i.id) FILTER (WHERE i.type = 'lost')::int  AS lost,
                COUNT(i.id) FILTER (WHERE i.type = 'found')::int AS found
         FROM generate_series(
                (now() AT TIME ZONE $1)::date - ($2::int - 1),
                (now() AT TIME ZONE $1)::date,
                interval '1 day'
              ) AS d(day)
         LEFT JOIN items i ON (i.created_at AT TIME ZONE $1)::date = d.day::date
         GROUP BY d.day
         ORDER BY d.day`,
      [REPORTING_TIMEZONE, DAILY_WINDOW_DAYS],
    ),
    query<{
      category: ItemCategory;
      lost: number;
      found: number;
      resolved: number;
    }>(`
        SELECT category,
               COUNT(*) FILTER (WHERE type = 'lost')::int        AS lost,
               COUNT(*) FILTER (WHERE type = 'found')::int       AS found,
               COUNT(*) FILTER (WHERE status = 'resolved')::int  AS resolved
        FROM items
        GROUP BY category
      `),
    query<{
      lower: number;
      pending: number;
      confirmed: number;
      rejected: number;
    }>(`
        SELECT LEAST(FLOOR(score / 10.0) * 10, 90)::int                AS lower,
               COUNT(*) FILTER (WHERE status = 'pending')::int        AS pending,
               COUNT(*) FILTER (WHERE status = 'confirmed')::int      AS confirmed,
               COUNT(*) FILTER (WHERE status = 'rejected')::int       AS rejected
        FROM matches
        GROUP BY 1
        ORDER BY 1
      `),
    queryOne<{ size: number }>(
      "SELECT pg_database_size(current_database())::float AS size",
    ),
    query<AdminActionRow>(
      "SELECT * FROM admin_actions ORDER BY created_at DESC LIMIT 6",
    ),
  ]);

  // Every category appears, even with zero reports, in the shared list's order.
  const byCategory = new Map(categories.map((row) => [row.category, row]));
  const categoryBreakdown: CategoryBreakdown[] = ITEM_CATEGORIES.map(
    ({ value }) => ({
      category: value,
      lost: byCategory.get(value)?.lost ?? 0,
      found: byCategory.get(value)?.found ?? 0,
      resolved: byCategory.get(value)?.resolved ?? 0,
    }),
  );

  // Bands from the threshold's band up to 90–100, zero-filled.
  const byBand = new Map(bands.map((row) => [row.lower, row]));
  const scoreBands: ScoreBand[] = [];
  for (
    let lower = Math.floor(MATCH_THRESHOLD / 10) * 10;
    lower <= 90;
    lower += 10
  ) {
    const row = byBand.get(lower);
    scoreBands.push({
      band: scoreBandLabel(lower),
      pending: row?.pending ?? 0,
      confirmed: row?.confirmed ?? 0,
      rejected: row?.rejected ?? 0,
    });
  }

  const total = itemStats.total;

  return {
    users: {
      total: users?.total ?? 0,
      admins: users?.admins ?? 0,
      suspended: users?.suspended ?? 0,
      googleLinked: users?.google_linked ?? 0,
      newLast7Days: users?.new_last_7_days ?? 0,
    },
    items: {
      ...itemStats,
      newLast7Days: itemsRecent?.count ?? 0,
      recoveryRate:
        total > 0 ? Math.round((itemStats.resolved / total) * 100) : 0,
    },
    matches: {
      total: matches?.total ?? 0,
      pending: matches?.pending ?? 0,
      confirmed: matches?.confirmed ?? 0,
      rejected: matches?.rejected ?? 0,
      avgConfirmedScore: matches?.avg_confirmed ?? null,
      avgRejectedScore: matches?.avg_rejected ?? null,
      avgHoursToRecovery: matches?.avg_hours_to_recovery ?? null,
    },
    dailyReports: daily,
    categories: categoryBreakdown,
    scoreBands,
    matchThreshold: MATCH_THRESHOLD,
    database: { engine: "PostgreSQL", sizeBytes: dbSize?.size ?? 0 },
    recentActions: recent.map(toAdminActionRecord),
  };
}
