import { useState } from "react";
import { Link } from "react-router-dom";
import { Download, Loader2, MoreHorizontal, RefreshCw } from "lucide-react";
import type {
  AdminMatchRecord,
  AdminRerunResponse,
  MatchStatus,
  Paginated,
} from "@shared/api";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Banner,
  LoadingBlock,
  PageHeader,
  Pager,
  Pill,
  useConfirm,
  type PillTone,
} from "@/components/admin/AdminUI";
import { useAuth } from "@/context/AuthContext";
import {
  adminQueryString,
  downloadWithToken,
  useAdminMutation,
  useAdminQuery,
} from "@/lib/admin-api";
import { formatRelative, scoreTone } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<MatchStatus, PillTone> = {
  pending: "amber",
  confirmed: "green",
  rejected: "gray",
};

const STATUS_LABEL: Record<MatchStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  rejected: "Rejected",
};

function decisionNote(match: AdminMatchRecord): string | null {
  if (match.status === "pending") return null;
  if (match.decisionSource === "system")
    return "closed automatically — item already recovered";
  const who = match.decidedByName ?? "unknown";
  const when = match.decidedAt ? `, ${formatRelative(match.decidedAt)}` : "";
  return match.decisionSource === "admin"
    ? `admin override by ${who}${when}`
    : `by ${who}${when}`;
}

export default function AdminMatches() {
  const { token } = useAuth();
  const mutate = useAdminMutation();
  const [dialog, confirm] = useConfirm();

  const [status, setStatus] = useState("all");
  const [minScore, setMinScore] = useState("all");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"rerun" | "export" | null>(null);

  const { data, error, loading, reload } = useAdminQuery<
    Paginated<AdminMatchRecord>
  >(`/api/admin/matches${adminQueryString({ status, minScore, page })}`);

  const decide = async (match: AdminMatchRecord, next: MatchStatus) => {
    setNotice(null);
    setActionError(null);

    const reversing = match.status === "confirmed";
    const ok = await confirm({
      title:
        next === "confirmed"
          ? "Confirm this match on the students' behalf?"
          : reversing
            ? "Reverse this confirmed match?"
            : next === "rejected"
              ? "Reject this match?"
              : "Reset this match to pending?",
      description:
        next === "confirmed"
          ? "Both reports will be marked as recovered, the students will see each other's email, and other pending suggestions for these two items will be closed."
          : reversing
            ? "Both reports go back into the open feed (unless another confirmed match still closes one), and the matcher can suggest them again. Use this when a handover turned out to be wrong."
            : next === "rejected"
              ? "The suggestion is closed. Both reports stay open."
              : "The owners will be asked to decide on this suggestion again.",
      confirmLabel:
        next === "confirmed"
          ? "Confirm match"
          : reversing
            ? "Reverse"
            : "Continue",
      destructive: reversing,
    });
    if (!ok) return;

    const result = await mutate(`/api/admin/matches/${match.id}`, "PATCH", {
      status: next,
    });
    if (!result.ok)
      return setActionError(result.error ?? "Could not update the match");
    setNotice(`Match set to ${next}`);
    reload();
  };

  const rerun = async () => {
    setBusy("rerun");
    setNotice(null);
    setActionError(null);
    const result = await mutate<AdminRerunResponse>(
      "/api/admin/matches/rerun",
      "POST",
    );
    setBusy(null);
    if (!result.ok || !result.data)
      return setActionError(result.error ?? "Re-run failed");
    setNotice(
      `Scanned ${result.data.scannedItems} open reports — ${result.data.createdMatches} new match${
        result.data.createdMatches === 1 ? "" : "es"
      } found`,
    );
    reload();
  };

  const exportCsv = async () => {
    setBusy("export");
    setActionError(null);
    const problem = await downloadWithToken(
      "/api/admin/matches/export.csv",
      "matches.csv",
      token,
    );
    setBusy(null);
    if (problem) setActionError(problem);
  };

  return (
    <>
      {dialog}
      <PageHeader
        title="Matches"
        description="Every suggestion the matcher made, and how it was decided"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={exportCsv}
              disabled={busy !== null}
            >
              {busy === "export" ? (
                <Loader2 className="w-4 h-4 mr-1 animate-spin" />
              ) : (
                <Download className="w-4 h-4 mr-1" />
              )}
              Export CSV
            </Button>
            <Button size="sm" onClick={rerun} disabled={busy !== null}>
              <RefreshCw
                className={cn(
                  "w-4 h-4 mr-1",
                  busy === "rerun" && "animate-spin",
                )}
              />
              Re-run matcher
            </Button>
          </>
        }
      />

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        >
          <SelectTrigger
            className="sm:w-44 bg-white"
            aria-label="Filter by status"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="confirmed">Confirmed</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={minScore}
          onValueChange={(v) => {
            setMinScore(v);
            setPage(1);
          }}
        >
          <SelectTrigger
            className="sm:w-44 bg-white"
            aria-label="Minimum score"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any score</SelectItem>
            <SelectItem value="45">Score 45 or more</SelectItem>
            <SelectItem value="60">Score 60 or more</SelectItem>
            <SelectItem value="75">Score 75 or more</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {notice && <Banner tone="success">{notice}</Banner>}
      {(actionError || error) && (
        <Banner tone="error">{actionError ?? error}</Banner>
      )}

      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        {!data && loading ? (
          <LoadingBlock />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="text-left font-medium px-4 py-3">Score</th>
                <th className="text-left font-medium px-4 py-3">Lost report</th>
                <th className="text-left font-medium px-4 py-3">
                  Found report
                </th>
                <th className="text-left font-medium px-4 py-3">Why</th>
                <th className="text-left font-medium px-4 py-3">Outcome</th>
                <th className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data?.rows.map((match) => (
                <tr key={match.id} className="align-top hover:bg-gray-50/60">
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-block rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums",
                        scoreTone(match.score),
                      )}
                    >
                      {match.score}%
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-[14rem]">
                    <Link
                      to={`/item/${match.lostItemId}`}
                      className="font-medium text-gray-900 hover:text-orange-700 hover:underline line-clamp-2"
                    >
                      {match.lostItemTitle}
                    </Link>
                    <p className="text-xs text-gray-500">
                      {match.lostItemOwner}
                    </p>
                  </td>
                  <td className="px-4 py-3 max-w-[14rem]">
                    <Link
                      to={`/item/${match.foundItemId}`}
                      className="font-medium text-gray-900 hover:text-orange-700 hover:underline line-clamp-2"
                    >
                      {match.foundItemTitle}
                    </Link>
                    <p className="text-xs text-gray-500">
                      {match.foundItemOwner}
                    </p>
                  </td>
                  <td className="px-4 py-3 max-w-[16rem]">
                    <ul className="text-xs text-gray-600 space-y-0.5">
                      {match.reasons.slice(0, 3).map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                      {match.reasons.length > 3 && (
                        <li className="text-gray-400">
                          +{match.reasons.length - 3} more
                        </li>
                      )}
                    </ul>
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={STATUS_TONE[match.status]}>
                      {STATUS_LABEL[match.status]}
                    </Pill>
                    {decisionNote(match) && (
                      <p className="text-xs text-gray-500 mt-1 max-w-[12rem]">
                        {decisionNote(match)}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label="Match actions"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel className="text-xs text-gray-500 font-normal">
                          Admin override
                        </DropdownMenuLabel>
                        {match.status !== "confirmed" && (
                          <DropdownMenuItem
                            onSelect={() => decide(match, "confirmed")}
                          >
                            Confirm match
                          </DropdownMenuItem>
                        )}
                        {match.status !== "rejected" && (
                          <DropdownMenuItem
                            onSelect={() => decide(match, "rejected")}
                          >
                            {match.status === "confirmed"
                              ? "Reverse (reject) match"
                              : "Reject match"}
                          </DropdownMenuItem>
                        )}
                        {match.status !== "pending" && (
                          <DropdownMenuItem
                            onSelect={() => decide(match, "pending")}
                          >
                            Reset to pending
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
              {data && data.rows.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-gray-500"
                  >
                    No matches here yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {data && (
        <Pager
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onPage={setPage}
        />
      )}
    </>
  );
}
