import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useItems } from "@/context/ItemsContext";
import MatchRow from "@/components/MatchRow";
import { apiRequest } from "@/lib/api";
import { formatDate, formatRelative } from "@/lib/format";
import type { ItemRecord, MatchRecord, MatchesResponse } from "@shared/api";
import { categoryLabel } from "@shared/api";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import SiteHeader from "@/components/SiteHeader";

/**
 * Full view of a single report — the page a card title links to.
 *
 * Public, like the home feed: guests may read it, but the API withholds contact
 * details from them. When the viewer owns the report this is also where they
 * edit it, delete it, and work through the matches found for that one item.
 */
export default function ItemDetail() {
  const { id } = useParams<{ id: string }>();
  const { token, currentUser } = useAuth();
  const { deleteItem, runMatching, respondToMatch } = useItems();
  const navigate = useNavigate();

  const [item, setItem] = useState<ItemRecord | null>(null);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isOwner = Boolean(
    currentUser && item && item.reportedBy === currentUser.id,
  );

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);

    const result = await apiRequest<{ item: ItemRecord }>(`/api/items/${id}`, {
      token,
    });
    if (!result.ok || !result.data) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setItem(result.data.item);
    setNotFound(false);

    // Matches are owner-only on the API, so only ask for them when they'd be allowed.
    if (
      token &&
      currentUser &&
      result.data.item.reportedBy === currentUser.id
    ) {
      const matchResult = await apiRequest<MatchesResponse>(
        `/api/matches/item/${id}`,
        { token },
      );
      if (matchResult.ok && matchResult.data)
        setMatches(matchResult.data.matches);
    } else {
      setMatches([]);
    }

    setLoading(false);
  }, [id, token, currentUser]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDelete = async () => {
    if (!item) return;
    if (
      !window.confirm(
        `Delete your report "${item.title}"? This cannot be undone.`,
      )
    )
      return;

    setBusy(true);
    const result = await deleteItem(item.id);
    setBusy(false);

    if (result.ok) {
      navigate("/dashboard");
    } else {
      setError(result.error ?? "Could not delete the report");
    }
  };

  const handleRunMatching = async () => {
    if (!item) return;

    setBusy(true);
    setNotice(null);
    setError(null);

    const result = await runMatching(item.id);
    setBusy(false);

    if (!result.ok) {
      setError(result.error ?? "Matching failed");
    } else {
      setNotice(result.message ?? null);
      void load();
    }
  };

  const handleMatchResponse = async (
    matchId: string,
    status: "confirmed" | "rejected",
  ) => {
    setBusy(true);
    setNotice(null);
    setError(null);

    const result = await respondToMatch(matchId, status);
    setBusy(false);

    if (!result.ok) {
      setError(result.error ?? "Could not update the match");
    } else {
      setNotice(
        status === "confirmed"
          ? "Match confirmed — both reports are now marked as recovered."
          : "Match rejected. This report stays open.",
      );
      void load();
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50 flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-orange-600 animate-spin" />
      </div>
    );
  }

  if (notFound || !item) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-xl p-10 border border-gray-200 text-center max-w-md">
          <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            Report not found
          </h2>
          <p className="text-gray-500 mb-6">
            This report may have been deleted, or the link is incorrect.
          </p>
          <Link to="/">
            <Button className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600">
              Back to the feed
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const isLost = item.type === "lost";
  const isResolved = item.status === "resolved";

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <SiteHeader />

      <div className="max-w-3xl mx-auto px-6 py-12">
        <Link
          to={currentUser ? "/dashboard" : "/"}
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </Link>

        {notice && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6 text-sm text-green-800">
            {notice}
          </div>
        )}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="bg-white rounded-2xl shadow-xl p-8 border border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                  isLost
                    ? "bg-red-100 text-red-700"
                    : "bg-green-100 text-green-700"
                }`}
              >
                {isLost ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                {isLost ? "Lost" : "Found"}
              </span>
              {isResolved && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-600 text-white">
                  <CheckCircle2 className="w-3 h-3" />
                  Recovered
                </span>
              )}
              <span className="text-xs text-gray-400">
                {categoryLabel(item.category)}
              </span>
            </div>

            {isOwner && (
              <div className="flex gap-2">
                {!isResolved && (
                  <Link to={`/post-item/${item.id}`}>
                    <Button variant="outline" size="sm">
                      <Pencil className="w-4 h-4 mr-1.5" />
                      Edit
                    </Button>
                  </Link>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  disabled={busy}
                  onClick={() => void handleDelete()}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>

          <h2 className="text-2xl font-bold text-gray-900 mb-3">
            {item.title}
          </h2>

          {item.photoUrl && (
            <a
              href={item.photoUrl}
              target="_blank"
              rel="noreferrer"
              className="block mb-5"
            >
              <img
                src={item.photoUrl}
                alt={`Photo of ${item.title}`}
                className="w-full max-h-[28rem] object-contain rounded-xl bg-gray-100 border border-gray-200"
              />
            </a>
          )}

          <p className="text-gray-700 whitespace-pre-wrap mb-6">
            {item.description}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <div className="flex items-center gap-3 bg-orange-50 rounded-xl p-4 border border-orange-200">
              <MapPin className="w-5 h-5 text-orange-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold">
                  Location
                </p>
                <p className="font-semibold text-gray-900 truncate">
                  {item.location}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 bg-orange-50 rounded-xl p-4 border border-orange-200">
              <Calendar className="w-5 h-5 text-orange-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold">
                  Date {isLost ? "lost" : "found"}
                </p>
                <p className="font-semibold text-gray-900">
                  {formatDate(item.date)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-sm text-gray-500 mb-6">
            <User className="w-4 h-4 text-gray-400" />
            Reported by {item.reportedByName} · {formatRelative(item.createdAt)}
          </div>

          {/* Contact details only arrive from the API for signed-in requests. */}
          {item.contactEmail || item.contactPhone ? (
            <div className="border-t border-gray-100 pt-6 space-y-2">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                Contact
              </p>
              {item.contactEmail && (
                <a
                  href={`mailto:${item.contactEmail}`}
                  className="flex items-center gap-2 text-orange-600 hover:text-orange-700 font-medium"
                >
                  <Mail className="w-4 h-4" />
                  {item.contactEmail}
                </a>
              )}
              {item.contactPhone && (
                <div className="flex items-center gap-2 text-gray-600">
                  <Phone className="w-4 h-4 text-gray-400" />
                  {item.contactPhone}
                </div>
              )}
            </div>
          ) : (
            !currentUser && (
              <div className="border-t border-gray-100 pt-6">
                <p className="text-sm text-gray-500">
                  <Link
                    to="/login"
                    className="text-orange-600 font-semibold hover:text-orange-700"
                  >
                    Sign in
                  </Link>{" "}
                  to see contact details for this report.
                </p>
              </div>
            )
          )}
        </div>

        {/* Owner-only: the matches found for this one report. */}
        {isOwner && !isResolved && (
          <div className="bg-white rounded-2xl shadow-xl p-8 border border-gray-200 mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-orange-500" />
                Matches for this report
              </h3>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void handleRunMatching()}
              >
                <Sparkles className="w-4 h-4 mr-1.5" />
                Find matches
              </Button>
            </div>

            {matches.length === 0 ? (
              <p className="text-gray-500 text-sm">
                No matches yet. We compare this report against every new item
                automatically.
              </p>
            ) : (
              <div className="space-y-4">
                {matches.map((match) => (
                  <MatchRow
                    key={match.id}
                    match={match}
                    isMine={(matchItemId) => matchItemId === item.id}
                    busy={busy}
                    onRespond={handleMatchResponse}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
