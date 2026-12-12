import type { MatchStatus } from "../../shared/api";
import {
  findItemById,
  listMatchCandidates,
  reopenItemsWithoutConfirmedMatch,
  updateItemStatus,
} from "../db/items-repo";
import {
  findMatchById,
  insertMatch,
  lockMatchForDecision,
  rejectOtherPendingMatches,
  updateMatchStatus,
  userOwnsMatch,
  type MatchRow,
} from "../db/matches-repo";
import { withTransaction } from "../db/postgres";
import { MATCH_THRESHOLD, computeMatchScore } from "./matching";
import {
  notifyAdminMatchChange,
  notifyClosedMatches,
  notifyNewMatch,
  notifyOwnerDecision,
} from "./notifications";

/**
 * Score one item against every open item of the opposite type and persist any
 * pair that clears MATCH_THRESHOLD.
 *
 * Called automatically when an item is reported or edited, and on demand from
 * POST /api/matches/run. Duplicate pairs are rejected by the UNIQUE constraint
 * on (lost_item_id, found_item_id), so it is safe to re-run at any time.
 *
 * Each new match notifies the owners. `notifyReporter: false` skips the owner of
 * `itemId`, who is looking at the results on screen already.
 */
export async function runMatchesForItem(
  itemId: string,
  { notifyReporter = false }: { notifyReporter?: boolean } = {},
): Promise<MatchRow[]> {
  const source = await findItemById(itemId);
  if (!source || source.status === "resolved") return [];

  const oppositeType = source.type === "lost" ? "found" : "lost";
  const created: MatchRow[] = [];

  for (const candidate of await listMatchCandidates(oppositeType)) {
    const lost = source.type === "lost" ? source : candidate;
    const found = source.type === "found" ? source : candidate;

    // Matching a student's own lost report against their own found report is
    // noise, never a recovery — skip it.
    if (lost.reported_by === found.reported_by) continue;

    const { score, reasons } = computeMatchScore(lost, found);
    if (score < MATCH_THRESHOLD) continue;

    const row = await insertMatch({
      lostItemId: lost.id,
      foundItemId: found.id,
      score,
      reasons,
    });
    if (row) {
      created.push(row);
      await notifyNewMatch(
        row,
        notifyReporter ? undefined : source.reported_by,
      );
    }
  }

  return created.sort((a, b) => b.score - a.score);
}

export type DecisionResult =
  | { ok: true; matchId: string; closedOthers: number }
  | { ok: false; httpStatus: 400 | 403 | 404 | 409; error: string };

const ALREADY_RECOVERED =
  "One of these items has already been marked as recovered";

/**
 * Confirming means the item changed hands: the match is confirmed, both reports
 * close, and any other pending suggestion for either item is closed too (and
 * the students on the other side of those are told). Caller must hold the
 * locks from lockMatchForDecision().
 */
async function applyConfirmation(
  row: MatchRow,
  decidedBy: string,
  source: "owner" | "admin",
): Promise<number> {
  await updateMatchStatus(row.id, "confirmed", decidedBy, source);
  await updateItemStatus(row.lost_item_id, "resolved");
  await updateItemStatus(row.found_item_id, "resolved");
  const closed = await rejectOtherPendingMatches(row.id, [
    row.lost_item_id,
    row.found_item_id,
  ]);
  await notifyClosedMatches(row, closed);
  return closed.length;
}

/**
 * A student confirms or rejects a suggestion on one of their own reports.
 *
 * Runs in one transaction with the match and both items locked, so if the
 * finder and the owner of a competing report click "confirm" at the same
 * instant, exactly one succeeds and the other gets a clear 409. The other
 * party's notification commits in the same transaction.
 */
export async function decideMatchAsOwner(
  matchId: string,
  userId: string,
  decision: "confirmed" | "rejected",
): Promise<DecisionResult> {
  return withTransaction(async (): Promise<DecisionResult> => {
    const row = await lockMatchForDecision(matchId);
    if (!row) return { ok: false, httpStatus: 404, error: "Match not found" };
    if (!userOwnsMatch(row, userId)) {
      return {
        ok: false,
        httpStatus: 403,
        error: "You can only manage matches for your own reports",
      };
    }
    if (row.status !== "pending") {
      return {
        ok: false,
        httpStatus: 409,
        error: `This match was already ${row.status}`,
      };
    }

    if (decision === "rejected") {
      await updateMatchStatus(row.id, "rejected", userId, "owner");
      await notifyOwnerDecision(row, userId, "rejected");
      return { ok: true, matchId: row.id, closedOthers: 0 };
    }

    if (
      row.lost_item_status === "resolved" ||
      row.found_item_status === "resolved"
    ) {
      return { ok: false, httpStatus: 409, error: ALREADY_RECOVERED };
    }
    const closedOthers = await applyConfirmation(row, userId, "owner");
    await notifyOwnerDecision(row, userId, "confirmed");
    return { ok: true, matchId: row.id, closedOthers };
  });
}

/**
 * An admin sets a match to any status — the dispute-resolution path.
 *
 * Reversing a confirmation reopens both reports (unless another confirmed match
 * still holds one closed). Must be called inside the transaction that also
 * writes the audit-log entry, so the change and its record commit together.
 */
export async function decideMatchAsAdmin(
  matchId: string,
  adminId: string,
  target: MatchStatus,
): Promise<DecisionResult & { previous?: MatchStatus; row?: MatchRow }> {
  const row = await lockMatchForDecision(matchId);
  if (!row) return { ok: false, httpStatus: 404, error: "Match not found" };
  if (row.status === target) {
    return {
      ok: false,
      httpStatus: 400,
      error: `This match is already ${target}`,
    };
  }

  let closedOthers = 0;
  if (target === "confirmed") {
    if (
      row.lost_item_status === "resolved" ||
      row.found_item_status === "resolved"
    ) {
      return { ok: false, httpStatus: 409, error: ALREADY_RECOVERED };
    }
    closedOthers = await applyConfirmation(row, adminId, "admin");
  } else {
    await updateMatchStatus(row.id, target, adminId, "admin");
    if (row.status === "confirmed") {
      await reopenItemsWithoutConfirmedMatch([
        row.lost_item_id,
        row.found_item_id,
      ]);
    }
  }

  await notifyAdminMatchChange(row, row.status, target);
  const fresh = (await findMatchById(row.id)) ?? row;
  return {
    ok: true,
    matchId: row.id,
    closedOthers,
    previous: row.status,
    row: fresh,
  };
}
