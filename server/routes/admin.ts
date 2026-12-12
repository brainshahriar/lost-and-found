import { RequestHandler } from "express";
import {
  isItemCategory,
  type AccountStatus,
  type AdminRerunResponse,
  type AdminUpdateItemRequest,
  type AdminUpdateMatchRequest,
  type AdminUpdateUserRequest,
  type ItemStatus,
  type ItemType,
  type MatchStatus,
  type Paginated,
  type UserRole,
} from "../../shared/api";
import {
  getAdminOverview,
  listAdminActions,
  logAdminAction,
} from "../db/admin-repo";
import {
  deleteItem,
  findItemById,
  listItemsForAdmin,
  listOpenItemIds,
  toAdminItemRecord,
  updateItemStatus,
} from "../db/items-repo";
import {
  findMatchById,
  listAllMatchesForExport,
  listMatchesForAdmin,
  toAdminMatchRecord,
} from "../db/matches-repo";
import { isUuid, query, queryOne, withTransaction } from "../db/postgres";
import {
  deleteUser,
  findAdminUserById,
  findUserById,
  listUsersForAdmin,
  setUserRole,
  setUserStatus,
  toAdminUserRecord,
} from "../db/users-repo";
import {
  pagination,
  queryParam,
  routeParam,
  sendServerError,
} from "../lib/http";
import { decideMatchAsAdmin, runMatchesForItem } from "../lib/match-service";
import { notify } from "../lib/notifications";

/**
 * The backend dashboard API. Every route here sits behind requireAdmin.
 *
 * Every change is written to admin_actions inside the same transaction as the
 * change itself, so the audit log can never disagree with the data.
 */

function actor(req: Parameters<RequestHandler>[0]) {
  return { adminId: req.authUser!.userId, adminEmail: req.authUser!.email };
}

/** A failure decided inside a transaction, returned (not thrown) so it rolls back cleanly. */
class Refusal extends Error {
  constructor(
    readonly httpStatus: number,
    message: string,
  ) {
    super(message);
  }
}

// ─── Overview ────────────────────────────────────────────────

export const handleAdminOverview: RequestHandler = async (_req, res) => {
  try {
    return res.status(200).json(await getAdminOverview());
  } catch (error) {
    return sendServerError(res, "Failed to load the overview", error);
  }
};

// ─── Users ───────────────────────────────────────────────────

export const handleAdminListUsers: RequestHandler = async (req, res) => {
  try {
    const q = req.query as Record<string, unknown>;
    const { page, pageSize, limit, offset } = pagination(q);
    const role = queryParam(q.role);
    const status = queryParam(q.status);

    const { rows, total } = await listUsersForAdmin({
      q: queryParam(q.q),
      role:
        role === "admin" || role === "student" ? (role as UserRole) : undefined,
      status:
        status === "active" || status === "suspended"
          ? (status as AccountStatus)
          : undefined,
      limit,
      offset,
    });

    const response: Paginated<ReturnType<typeof toAdminUserRecord>> = {
      rows: rows.map(toAdminUserRecord),
      total,
      page,
      pageSize,
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to load users", error);
  }
};

/**
 * Locks every active admin row and counts them, so two admins demoting each
 * other at the same moment cannot leave the portal with none.
 */
async function lockActiveAdminCount(): Promise<number> {
  const rows = await query<{ id: string }>(
    "SELECT id FROM users WHERE role = 'admin' AND status = 'active' FOR UPDATE",
  );
  return rows.length;
}

export const handleAdminUpdateUser: RequestHandler = async (req, res) => {
  try {
    const { adminId, adminEmail } = actor(req);
    const targetId = routeParam(req.params.id);
    const body = (req.body ?? {}) as AdminUpdateUserRequest;

    if (
      body.role !== undefined &&
      body.role !== "admin" &&
      body.role !== "student"
    ) {
      return res
        .status(400)
        .json({ error: "role must be 'admin' or 'student'" });
    }
    if (
      body.status !== undefined &&
      body.status !== "active" &&
      body.status !== "suspended"
    ) {
      return res
        .status(400)
        .json({ error: "status must be 'active' or 'suspended'" });
    }
    if (body.role === undefined && body.status === undefined) {
      return res
        .status(400)
        .json({ error: "Nothing to change — send role and/or status" });
    }

    const updated = await withTransaction(async () => {
      const target = await findUserById(targetId);
      if (!target) throw new Refusal(404, "User not found");

      const losesAdmin =
        target.role === "admin" &&
        target.status === "active" &&
        (body.role === "student" || body.status === "suspended");

      if (target.id === adminId && losesAdmin) {
        throw new Refusal(
          400,
          "You cannot remove your own admin access or suspend yourself",
        );
      }
      if (losesAdmin && (await lockActiveAdminCount()) <= 1) {
        throw new Refusal(
          409,
          "The portal must keep at least one active admin",
        );
      }

      const changes: string[] = [];
      if (body.role !== undefined && body.role !== target.role) {
        await setUserRole(target.id, body.role);
        changes.push(
          body.role === "admin" ? "promoted to admin" : "changed to student",
        );
      }
      if (body.status !== undefined && body.status !== target.status) {
        await setUserStatus(target.id, body.status);
        changes.push(body.status === "suspended" ? "suspended" : "reactivated");
      }

      if (body.role !== undefined && body.role !== target.role) {
        await notify(target.id, {
          type: "account",
          title:
            body.role === "admin"
              ? "You are now an admin"
              : "Your admin access was removed",
          body:
            body.role === "admin"
              ? "You can now open the admin dashboard from the menu to manage reports, matches and users."
              : "Your account is a regular student account again.",
          link: body.role === "admin" ? "/admin" : "/dashboard",
        });
      }
      if (body.status === "active" && target.status === "suspended") {
        await notify(target.id, {
          type: "account",
          title: "Your account has been reactivated",
          body: "You can sign in and use the portal again.",
          link: "/dashboard",
        });
      }

      if (changes.length > 0) {
        await logAdminAction({
          adminId,
          adminEmail,
          action: "user.update",
          targetType: "user",
          targetId: target.id,
          summary: `${target.email} ${changes.join(" and ")}`,
          details: {
            email: target.email,
            from: { role: target.role, status: target.status },
            to: {
              role: body.role ?? target.role,
              status: body.status ?? target.status,
            },
          },
        });
      }

      return target.id;
    });

    const row = await findAdminUserById(updated);
    return res.status(200).json({ user: toAdminUserRecord(row!) });
  } catch (error) {
    if (error instanceof Refusal)
      return res.status(error.httpStatus).json({ error: error.message });
    return sendServerError(res, "Failed to update user", error);
  }
};

export const handleAdminDeleteUser: RequestHandler = async (req, res) => {
  try {
    const { adminId, adminEmail } = actor(req);
    const targetId = routeParam(req.params.id);

    await withTransaction(async () => {
      const target = await findUserById(targetId);
      if (!target) throw new Refusal(404, "User not found");
      if (target.id === adminId)
        throw new Refusal(400, "You cannot delete your own account here");
      if (
        target.role === "admin" &&
        target.status === "active" &&
        (await lockActiveAdminCount()) <= 1
      ) {
        throw new Refusal(
          409,
          "The portal must keep at least one active admin",
        );
      }

      const counted = await queryOne<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM items WHERE reported_by = $1",
        [target.id],
      );

      await deleteUser(target.id);
      await logAdminAction({
        adminId,
        adminEmail,
        action: "user.delete",
        targetType: "user",
        targetId: target.id,
        summary: `Deleted ${target.email} and ${counted?.count ?? 0} report(s)`,
        details: {
          email: target.email,
          fullName: target.full_name,
          reports: counted?.count ?? 0,
        },
      });
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    if (error instanceof Refusal)
      return res.status(error.httpStatus).json({ error: error.message });
    return sendServerError(res, "Failed to delete user", error);
  }
};

// ─── Items ───────────────────────────────────────────────────

export const handleAdminListItems: RequestHandler = async (req, res) => {
  try {
    const q = req.query as Record<string, unknown>;
    const { page, pageSize } = pagination(q);
    const type = queryParam(q.type);
    const status = queryParam(q.status);
    const category = queryParam(q.category);

    const { rows, total } = await listItemsForAdmin({
      q: queryParam(q.q),
      type:
        type === "lost" || type === "found" ? (type as ItemType) : undefined,
      status:
        status === "lost" || status === "found" || status === "resolved"
          ? (status as ItemStatus)
          : undefined,
      category: category && isItemCategory(category) ? category : undefined,
      page,
      limit: pageSize,
    });

    return res
      .status(200)
      .json({ rows: rows.map(toAdminItemRecord), total, page, pageSize });
  } catch (error) {
    return sendServerError(res, "Failed to load reports", error);
  }
};

export const handleAdminUpdateItem: RequestHandler = async (req, res) => {
  try {
    const { adminId, adminEmail } = actor(req);
    const { status } = (req.body ?? {}) as AdminUpdateItemRequest;
    if (status !== "open" && status !== "resolved") {
      return res
        .status(400)
        .json({ error: "status must be 'open' or 'resolved'" });
    }

    await withTransaction(async () => {
      // Lock first, then read, so the status checked below cannot change
      // underneath us before the update.
      const id = routeParam(req.params.id);
      if (isUuid(id))
        await query("SELECT id FROM items WHERE id = $1 FOR UPDATE", [id]);
      const item = await findItemById(id);
      if (!item) throw new Refusal(404, "Report not found");

      if (status === "resolved") {
        if (item.status === "resolved")
          throw new Refusal(400, "This report is already resolved");
        await updateItemStatus(item.id, "resolved");
      } else {
        if (item.status !== "resolved")
          throw new Refusal(400, "This report is already open");
        const held = await queryOne<{ id: string }>(
          `SELECT id FROM matches
           WHERE status = 'confirmed' AND (lost_item_id = $1 OR found_item_id = $1)
           LIMIT 1`,
          [item.id],
        );
        if (held) {
          throw new Refusal(
            409,
            "A confirmed match closed this report — reverse that match instead, which reopens both reports",
          );
        }
        await updateItemStatus(item.id, item.type);
      }

      if (item.reported_by !== adminId) {
        await notify(item.reported_by, {
          type: "report_moderated",
          title:
            status === "resolved"
              ? `"${item.title}" was marked as recovered`
              : `"${item.title}" was reopened`,
          body:
            status === "resolved"
              ? "An admin closed this report — for example because the item was handed in at the Lost & Found desk."
              : "An admin put this report back in the public feed. The matcher will keep checking new reports against it.",
          link: `/item/${item.id}`,
        });
      }

      await logAdminAction({
        adminId,
        adminEmail,
        action: status === "resolved" ? "item.resolve" : "item.reopen",
        targetType: "item",
        targetId: item.id,
        summary: `${status === "resolved" ? "Marked resolved" : "Reopened"}: "${item.title}"`,
        details: { title: item.title, type: item.type, from: item.status },
      });
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    if (error instanceof Refusal)
      return res.status(error.httpStatus).json({ error: error.message });
    return sendServerError(res, "Failed to update report", error);
  }
};

export const handleAdminDeleteItem: RequestHandler = async (req, res) => {
  try {
    const { adminId, adminEmail } = actor(req);

    await withTransaction(async () => {
      const item = await findItemById(routeParam(req.params.id));
      if (!item) throw new Refusal(404, "Report not found");

      await deleteItem(item.id);
      if (item.reported_by !== adminId) {
        await notify(item.reported_by, {
          type: "report_moderated",
          title: `Your report "${item.title}" was removed`,
          body:
            "An admin removed this report because it broke the portal's rules. " +
            "Contact the Lost & Found office if you think this was a mistake.",
          link: null,
        });
      }
      await logAdminAction({
        adminId,
        adminEmail,
        action: "item.delete",
        targetType: "item",
        targetId: item.id,
        summary: `Deleted ${item.type} report "${item.title}" by ${item.contact_email}`,
        details: {
          title: item.title,
          type: item.type,
          category: item.category,
          reporter: item.contact_email,
        },
      });
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    if (error instanceof Refusal)
      return res.status(error.httpStatus).json({ error: error.message });
    return sendServerError(res, "Failed to delete report", error);
  }
};

// ─── Matches ─────────────────────────────────────────────────

export const handleAdminListMatches: RequestHandler = async (req, res) => {
  try {
    const q = req.query as Record<string, unknown>;
    const { page, pageSize, limit, offset } = pagination(q);
    const status = queryParam(q.status);
    const minScore = Number(queryParam(q.minScore));

    const { rows, total } = await listMatchesForAdmin({
      status:
        status === "pending" || status === "confirmed" || status === "rejected"
          ? (status as MatchStatus)
          : undefined,
      minScore: Number.isFinite(minScore) ? minScore : undefined,
      q: queryParam(q.q),
      limit,
      offset,
    });

    return res
      .status(200)
      .json({ rows: rows.map(toAdminMatchRecord), total, page, pageSize });
  } catch (error) {
    return sendServerError(res, "Failed to load matches", error);
  }
};

export const handleAdminUpdateMatch: RequestHandler = async (req, res) => {
  try {
    const { adminId, adminEmail } = actor(req);
    const { status } = (req.body ?? {}) as AdminUpdateMatchRequest;
    if (
      status !== "pending" &&
      status !== "confirmed" &&
      status !== "rejected"
    ) {
      return res
        .status(400)
        .json({ error: "status must be 'pending', 'confirmed' or 'rejected'" });
    }

    const matchId = await withTransaction(async () => {
      const result = await decideMatchAsAdmin(
        routeParam(req.params.id),
        adminId,
        status,
      );
      if (result.ok === false)
        throw new Refusal(result.httpStatus, result.error);

      const row = result.row!;
      await logAdminAction({
        adminId,
        adminEmail,
        action: `match.${status}`,
        targetType: "match",
        targetId: row.id,
        summary:
          `Match "${row.lost_item_title}" ↔ "${row.found_item_title}" changed ` +
          `from ${result.previous} to ${status}` +
          (result.closedOthers
            ? ` (${result.closedOthers} other suggestion(s) closed)`
            : ""),
        details: {
          score: row.score,
          from: result.previous,
          to: status,
          closedOthers: result.closedOthers,
        },
      });
      return row.id;
    });

    const updated = await findMatchById(matchId);
    return res.status(200).json({ match: toAdminMatchRecord(updated!) });
  } catch (error) {
    if (error instanceof Refusal)
      return res.status(error.httpStatus).json({ error: error.message });
    return sendServerError(res, "Failed to update match", error);
  }
};

/** Re-scores every open report — useful after the threshold or weights change. */
export const handleAdminRerunMatches: RequestHandler = async (req, res) => {
  try {
    const { adminId, adminEmail } = actor(req);
    const ids = await listOpenItemIds();

    let created = 0;
    for (const id of ids) {
      created += (await runMatchesForItem(id, { notifyReporter: true })).length;
    }

    await logAdminAction({
      adminId,
      adminEmail,
      action: "matches.rerun",
      targetType: "system",
      summary: `Re-ran the matcher over ${ids.length} open report(s): ${created} new match(es)`,
      details: { scannedItems: ids.length, createdMatches: created },
    });

    const response: AdminRerunResponse = {
      scannedItems: ids.length,
      createdMatches: created,
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to re-run the matcher", error);
  }
};

/**
 * Neutralises spreadsheet formula injection: a title such as `=HYPERLINK(...)`
 * would otherwise execute when the export is opened in Excel.
 */
function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Every match with its score and outcome — the evaluation dataset for the
 * matching algorithm (precision at each threshold, score separation, …).
 */
export const handleAdminExportMatches: RequestHandler = async (_req, res) => {
  try {
    const rows = await listAllMatchesForExport();
    const header = [
      "match_id",
      "created_at",
      "score",
      "status",
      "decision_source",
      "decided_at",
      "lost_item_id",
      "lost_item_title",
      "found_item_id",
      "found_item_title",
      "reasons",
    ];
    const lines = rows.map((row) =>
      [
        row.id,
        row.created_at,
        row.score,
        row.status,
        row.decision_source,
        row.decided_at,
        row.lost_item_id,
        row.lost_item_title,
        row.found_item_id,
        row.found_item_title,
        row.reasons.join("; "),
      ]
        .map(csvCell)
        .join(","),
    );

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="matches.csv"');
    return res.status(200).send([header.join(","), ...lines].join("\n") + "\n");
  } catch (error) {
    return sendServerError(res, "Failed to export matches", error);
  }
};

// ─── Audit log ───────────────────────────────────────────────

export const handleAdminActivity: RequestHandler = async (req, res) => {
  try {
    const { page, pageSize, limit, offset } = pagination(
      req.query as Record<string, unknown>,
      25,
    );
    const { rows, total } = await listAdminActions({ limit, offset });
    return res.status(200).json({ rows, total, page, pageSize });
  } catch (error) {
    return sendServerError(res, "Failed to load the activity log", error);
  }
};
