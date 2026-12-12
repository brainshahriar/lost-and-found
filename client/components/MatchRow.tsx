import { Button } from "@/components/ui/button";
import type { MatchRecord } from "@shared/api";
import { formatRelative, scoreTone } from "@/lib/format";
import { CheckCircle2, Mail, XCircle } from "lucide-react";

interface MatchRowProps {
  match: MatchRecord;
  /** True when the given item id belongs to the signed-in viewer. */
  isMine: (itemId: string) => boolean;
  busy: boolean;
  onRespond: (id: string, status: "confirmed" | "rejected") => void | Promise<void>;
}

/**
 * One potential match, framed from the viewer's side of the pairing.
 *
 * Shared by the Dashboard (list of every match across all of a student's
 * reports) and the single-item detail page (matches for one report), so the
 * confirm/reject UI and the counterpart-email reveal only exist in one place.
 */
export default function MatchRow({ match, isMine, busy, onRespond }: MatchRowProps) {
  const iOwnLost = isMine(match.lostItemId);
  const myTitle = iOwnLost ? match.lostItemTitle : match.foundItemTitle;
  const theirTitle = iOwnLost ? match.foundItemTitle : match.lostItemTitle;
  const theirName = iOwnLost ? match.foundItemOwner : match.lostItemOwner;
  const theirSide = iOwnLost ? "found" : "lost";

  return (
    <div
      className={`rounded-xl border p-5 ${
        match.status === "confirmed"
          ? "border-green-200 bg-green-50"
          : match.status === "rejected"
            ? "border-gray-200 bg-gray-50 opacity-70"
            : "border-orange-200 bg-orange-50/40"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide font-semibold text-gray-500 mb-1">
            Your report
          </p>
          <p className="font-bold text-gray-900">{myTitle}</p>
        </div>
        <span
          className={`text-sm font-bold px-3 py-1 rounded-full border flex-shrink-0 ${scoreTone(match.score)}`}
        >
          {match.score}% match
        </span>
      </div>

      <div className="border-l-2 border-orange-300 pl-4 mb-4">
        <p className="text-xs uppercase tracking-wide font-semibold text-gray-500 mb-1">
          {theirSide === "found" ? "Someone found" : "Someone lost"}
        </p>
        <p className="font-semibold text-gray-900">{theirTitle}</p>
        <p className="text-sm text-gray-500 mt-0.5">
          Reported by {theirName} · {formatRelative(match.createdAt)}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {match.reasons.map((reason) => (
          <span
            key={reason}
            className="text-xs bg-white border border-gray-200 text-gray-600 px-2.5 py-1 rounded-full"
          >
            {reason}
          </span>
        ))}
      </div>

      {match.status === "pending" && (
        <div className="flex gap-2">
          <Button
            size="sm"
            className="bg-green-600 hover:bg-green-700 text-white"
            disabled={busy}
            onClick={() => void onRespond(match.id, "confirmed")}
          >
            <CheckCircle2 className="w-4 h-4 mr-1.5" />
            This is mine
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void onRespond(match.id, "rejected")}
          >
            <XCircle className="w-4 h-4 mr-1.5" />
            Not a match
          </Button>
        </div>
      )}

      {match.status === "confirmed" && (
        <div className="bg-white rounded-lg border border-green-200 p-3">
          <p className="text-sm font-semibold text-green-800 flex items-center gap-2 mb-1">
            <CheckCircle2 className="w-4 h-4" />
            Confirmed - arrange the handover
          </p>
          {match.counterpartEmail ? (
            <a
              href={`mailto:${match.counterpartEmail}`}
              className="text-sm text-orange-600 hover:text-orange-700 font-medium inline-flex items-center gap-2"
            >
              <Mail className="w-4 h-4" />
              {match.counterpartEmail}
            </a>
          ) : (
            <p className="text-sm text-gray-500">Contact details unavailable.</p>
          )}
        </div>
      )}

      {match.status === "rejected" && (
        <p className="text-sm text-gray-500 flex items-center gap-2">
          <XCircle className="w-4 h-4" />
          You marked this as not a match.
        </p>
      )}
    </div>
  );
}
