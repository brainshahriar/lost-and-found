import type { MatchStatus, NotificationType } from "../../shared/api";
import type { MatchRow } from "../db/matches-repo";
import {
  claimPendingEmails,
  insertNotification,
  recordEmailResult,
} from "../db/notifications-repo";
import { isEmailConfigured, renderNotificationEmail, sendEmail } from "./email";

/**
 * Notifications: who is told what, and the email outbox.
 *
 * Every notification is first a database row (the in-app bell), written on the
 * caller's transaction. If email is configured, the row is also queued; the
 * queue is drained after the HTTP response is sent — by then the transaction
 * has committed, so nobody is ever emailed about a change that rolled back.
 */

let dispatchRequested = false;
let dispatching = false;

export async function notify(
  userId: string,
  input: {
    type: NotificationType;
    title: string;
    body: string;
    link?: string | null;
  },
): Promise<void> {
  const emailWanted = isEmailConfigured();
  await insertNotification(userId, input, emailWanted);
  if (emailWanted) dispatchRequested = true;
}

/** Called after every API response; cheap no-op unless something was queued. */
export function flushEmailQueue(): void {
  if (!dispatchRequested) return;
  dispatchRequested = false;
  void dispatchPendingEmails();
}

const BATCH_SIZE = 10;

/**
 * Sends queued emails. Failures stay queued (up to 3 attempts) and are retried
 * the next time something triggers a dispatch — no timer, so an idle server
 * can sleep on a free hosting plan.
 */
export async function dispatchPendingEmails(): Promise<{
  sent: number;
  failed: number;
}> {
  const result = { sent: 0, failed: 0 };
  if (!isEmailConfigured()) return result;
  if (dispatching) {
    dispatchRequested = true; // pick up the new rows once this run ends
    return result;
  }

  dispatching = true;
  try {
    for (;;) {
      const batch = await claimPendingEmails(BATCH_SIZE);
      let batchFailed = false;

      for (const email of batch) {
        try {
          await sendEmail({
            to: email.email,
            toName: email.full_name,
            ...renderNotificationEmail({
              name: email.full_name,
              title: email.title,
              body: email.body,
              link: email.link,
            }),
          });
          await recordEmailResult(email.id, true, email.email_attempts);
          result.sent++;
        } catch (error) {
          console.warn(
            `📧 Email to ${email.email} failed (attempt ${email.email_attempts}):`,
            error instanceof Error ? error.message : error,
          );
          await recordEmailResult(email.id, false, email.email_attempts);
          result.failed++;
          batchFailed = true;
        }
      }

      // Stop on a short batch, or on any failure (back off rather than retry
      // the same row straight away).
      if (batch.length < BATCH_SIZE || batchFailed) break;
    }
  } catch (error) {
    console.warn(
      "📧 Email dispatch stopped:",
      error instanceof Error ? error.message : error,
    );
  } finally {
    dispatching = false;
    if (dispatchRequested) flushEmailQueue();
  }

  return result;
}

// ─── Match events ────────────────────────────────────────────

/**
 * A new suggestion. Both owners are told, except `skipUserId` — the student who
 * just filed the report already sees the matches on screen.
 */
export async function notifyNewMatch(
  row: MatchRow,
  skipUserId?: string,
): Promise<void> {
  if (row.lost_owner_id !== skipUserId) {
    await notify(row.lost_owner_id, {
      type: "match_found",
      title: `Possible match for "${row.lost_item_title}"`,
      body:
        `${row.found_owner_name} reported finding "${row.found_item_title}" — a ${row.score}% ` +
        "match. Open your report to confirm or reject it.",
      link: `/item/${row.lost_item_id}`,
    });
  }
  if (row.found_owner_id !== skipUserId) {
    await notify(row.found_owner_id, {
      type: "match_found",
      title: `Someone may own "${row.found_item_title}"`,
      body:
        `${row.lost_owner_name} reported losing "${row.lost_item_title}" — a ${row.score}% ` +
        "match. Open your report to confirm or reject it.",
      link: `/item/${row.found_item_id}`,
    });
  }
}

/** One owner decided; tell the other one. */
export async function notifyOwnerDecision(
  row: MatchRow,
  deciderId: string,
  decision: "confirmed" | "rejected",
): Promise<void> {
  const deciderIsLostOwner = row.lost_owner_id === deciderId;
  const other = deciderIsLostOwner
    ? {
        id: row.found_owner_id,
        itemId: row.found_item_id,
        itemTitle: row.found_item_title,
      }
    : {
        id: row.lost_owner_id,
        itemId: row.lost_item_id,
        itemTitle: row.lost_item_title,
      };
  const decider = deciderIsLostOwner
    ? { name: row.lost_owner_name, email: row.lost_owner_email }
    : { name: row.found_owner_name, email: row.found_owner_email };

  if (decision === "confirmed") {
    await notify(other.id, {
      type: "match_confirmed",
      title: `Match confirmed for "${other.itemTitle}"`,
      body:
        `${decider.name} confirmed the match, so both reports are now marked as recovered. ` +
        `Contact them at ${decider.email} to arrange the handover.`,
      link: "/dashboard",
    });
  } else {
    await notify(other.id, {
      type: "match_rejected",
      title: `A suggested match for "${other.itemTitle}" was declined`,
      body:
        `${decider.name} declined this suggestion. Your report stays open, and new reports ` +
        "are still checked against it.",
      link: `/item/${other.itemId}`,
    });
  }
}

/**
 * Suggestions closed because one of their items was just recovered through a
 * different match. Only the student whose item was NOT in the confirmed pair
 * needs telling — the other one confirmed it.
 */
export async function notifyClosedMatches(
  confirmed: MatchRow,
  closed: MatchRow[],
): Promise<void> {
  const recoveredItems = new Set([
    confirmed.lost_item_id,
    confirmed.found_item_id,
  ]);

  for (const row of closed) {
    const lostIsOutsider = !recoveredItems.has(row.lost_item_id);
    const outsider = lostIsOutsider
      ? {
          id: row.lost_owner_id,
          itemId: row.lost_item_id,
          itemTitle: row.lost_item_title,
        }
      : {
          id: row.found_owner_id,
          itemId: row.found_item_id,
          itemTitle: row.found_item_title,
        };
    const recoveredTitle = lostIsOutsider
      ? row.found_item_title
      : row.lost_item_title;

    await notify(outsider.id, {
      type: "match_closed",
      title: `A suggestion for "${outsider.itemTitle}" was closed`,
      body:
        `"${recoveredTitle}" was matched with another report and returned, so this suggestion ` +
        "no longer applies. Your report stays open.",
      link: `/item/${outsider.itemId}`,
    });
  }
}

const STATUS_WORDS: Record<MatchStatus, string> = {
  confirmed: "confirmed — both reports are now marked as recovered",
  rejected: "rejected",
  pending: "back to pending, waiting for a decision",
};

/** An admin override — both owners are told what changed. */
export async function notifyAdminMatchChange(
  row: MatchRow,
  previous: MatchStatus,
  next: MatchStatus,
): Promise<void> {
  const reopened =
    previous === "confirmed" ? " Both reports are open again." : "";
  for (const party of [
    {
      id: row.lost_owner_id,
      itemId: row.lost_item_id,
      title: row.lost_item_title,
    },
    {
      id: row.found_owner_id,
      itemId: row.found_item_id,
      title: row.found_item_title,
    },
  ]) {
    await notify(party.id, {
      type: next === "confirmed" ? "match_confirmed" : "match_rejected",
      title: `An admin updated a match for "${party.title}"`,
      body:
        `The match between "${row.lost_item_title}" and "${row.found_item_title}" was set to ` +
        `${STATUS_WORDS[next]}.${reopened}`,
      link: next === "confirmed" ? "/dashboard" : `/item/${party.itemId}`,
    });
  }
}
