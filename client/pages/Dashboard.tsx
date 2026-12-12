import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useItems } from "@/context/ItemsContext";
import ItemCard from "@/components/ItemCard";
import MatchRow from "@/components/MatchRow";
import {
  ArrowRight,
  Calendar,
  Loader2,
  LogOut,
  Mail,
  Package,
  Pencil,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import SiteHeader from "@/components/SiteHeader";

export default function Dashboard() {
  const { isAuthenticated, currentUser, logout, authLoading } = useAuth();
  const {
    myItems,
    matches,
    loadingMine,
    refreshMine,
    deleteItem,
    runMatching,
    respondToMatch,
  } = useItems();
  const navigate = useNavigate();

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/login");
    }
  }, [authLoading, isAuthenticated, navigate]);

  const myItemIds = useMemo(
    () => new Set(myItems.map((item) => item.id)),
    [myItems],
  );

  const pendingMatches = matches.filter((m) => m.status === "pending");
  const confirmedMatches = matches.filter((m) => m.status === "confirmed");

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-600" />
      </div>
    );
  }

  if (!isAuthenticated || !currentUser) {
    return null;
  }

  const handleDelete = async (id: string, title: string) => {
    if (
      !window.confirm(`Delete your report "${title}"? This cannot be undone.`)
    )
      return;

    setBusyId(id);
    setError(null);
    setNotice(null);

    const result = await deleteItem(id);
    if (!result.ok) setError(result.error ?? "Could not delete the report");
    else setNotice("Report deleted");

    setBusyId(null);
  };

  const handleRunMatching = async (id: string) => {
    setBusyId(id);
    setError(null);
    setNotice(null);

    const result = await runMatching(id);
    if (!result.ok) setError(result.error ?? "Matching failed");
    else setNotice(result.message ?? null);

    setBusyId(null);
  };

  const handleMatchResponse = async (
    id: string,
    status: "confirmed" | "rejected",
  ) => {
    setBusyId(id);
    setError(null);
    setNotice(null);

    const result = await respondToMatch(id, status);
    if (!result.ok) {
      setError(result.error ?? "Could not update the match");
    } else {
      setNotice(
        status === "confirmed"
          ? "Match confirmed — both reports are now marked as recovered."
          : "Match rejected. Your report stays open.",
      );
    }

    setBusyId(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <SiteHeader />

      <div className="max-w-6xl mx-auto px-6 py-12 space-y-8">
        {/* Welcome Section */}
        <div className="bg-white rounded-2xl shadow-xl p-8 border border-gray-200">
          <div className="flex items-center gap-4 mb-6">
            {currentUser.avatarUrl ? (
              <img
                src={currentUser.avatarUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover ring-2 ring-orange-200"
              />
            ) : (
              <div className="w-16 h-16 bg-gradient-to-br from-orange-500 to-red-500 rounded-full flex items-center justify-center">
                <User className="w-8 h-8 text-white" />
              </div>
            )}
            <div>
              <h2 className="text-2xl font-bold text-gray-900">
                Welcome back, {currentUser.fullName}!
              </h2>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="text-gray-500">
                  Lost &amp; Found Portal Dashboard
                </p>
                {currentUser.hasGoogle && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full">
                    Google linked
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* User Info Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <InfoCard
              icon={<User className="w-5 h-5 text-orange-600" />}
              label="Name"
            >
              {currentUser.fullName}
            </InfoCard>
            <InfoCard
              icon={<Mail className="w-5 h-5 text-orange-600" />}
              label="Email"
            >
              {currentUser.email}
            </InfoCard>
            <InfoCard
              icon={<Calendar className="w-5 h-5 text-orange-600" />}
              label="Member Since"
            >
              {currentUser.createdAt}
            </InfoCard>
          </div>
        </div>

        {/* Personal counts, computed from the user's own records */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatTile
            label="My Reports"
            value={myItems.length}
            tone="text-gray-900"
          />
          <StatTile
            label="Pending Matches"
            value={pendingMatches.length}
            tone="text-amber-600"
          />
          <StatTile
            label="Confirmed"
            value={confirmedMatches.length}
            tone="text-green-600"
          />
          <StatTile
            label="Recovered Items"
            value={myItems.filter((item) => item.status === "resolved").length}
            tone="text-green-600"
          />
        </div>

        {notice && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-sm text-green-800">
            {notice}
          </div>
        )}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Quick Actions */}
        <div className="bg-white rounded-2xl shadow-xl p-8 border border-gray-200">
          <h3 className="text-xl font-bold text-gray-900 mb-6">
            Quick Actions
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Link to="/post-item">
              <div className="bg-gradient-to-r from-orange-500 to-red-500 rounded-xl p-6 text-white hover:shadow-lg transition cursor-pointer">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-lg font-bold">Report an Item</p>
                    <p className="text-sm opacity-90">
                      Post a lost or found item
                    </p>
                  </div>
                  <PlusCircle className="w-6 h-6" />
                </div>
              </div>
            </Link>
            <Link to="/">
              <div className="bg-gray-50 rounded-xl p-6 border border-gray-200 hover:shadow-lg transition cursor-pointer h-full">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-lg font-bold text-gray-900">
                      Browse All Reports
                    </p>
                    <p className="text-sm text-gray-500">
                      Search everything on campus
                    </p>
                  </div>
                  <ArrowRight className="w-6 h-6 text-gray-400" />
                </div>
              </div>
            </Link>
          </div>
        </div>

        {/* Potential Matches */}
        <div className="bg-white rounded-2xl shadow-xl p-8 border border-gray-200">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-orange-500" />
                Potential Matches
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                Scored automatically against every report on campus
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void refreshMine()}
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingMine ? "animate-spin" : ""}`}
              />
            </Button>
          </div>

          {loadingMine && matches.length === 0 ? (
            <div className="flex justify-center py-10">
              <Loader2 className="w-6 h-6 text-orange-600 animate-spin" />
            </div>
          ) : matches.length === 0 ? (
            <div className="text-center py-10">
              <Sparkles className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">
                No matches yet. Report a lost or found item and the matcher runs
                automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {matches.map((match) => (
                <MatchRow
                  key={match.id}
                  match={match}
                  isMine={(id) => myItemIds.has(id)}
                  busy={busyId === match.id}
                  onRespond={handleMatchResponse}
                />
              ))}
            </div>
          )}
        </div>

        {/* My Reports */}
        <div>
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-2xl font-bold text-gray-900">My Reports</h3>
              <p className="text-gray-600 mt-1">
                {myItems.length} report{myItems.length === 1 ? "" : "s"} filed
                by you
              </p>
            </div>
            <Link to="/post-item">
              <Button className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600">
                Report an Item
              </Button>
            </Link>
          </div>

          {loadingMine && myItems.length === 0 ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 text-orange-600 animate-spin" />
            </div>
          ) : myItems.length === 0 ? (
            <div className="bg-white rounded-xl shadow-md p-12 border border-gray-200 text-center">
              <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />
              <h4 className="text-xl font-bold text-gray-900 mb-2">
                You haven't reported anything
              </h4>
              <p className="text-gray-500 mb-6">
                Report a lost or found item and we'll start looking for matches
                straight away.
              </p>
              <Link to="/post-item">
                <Button className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600">
                  Report an Item
                </Button>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {myItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  actions={
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        disabled={
                          busyId === item.id || item.status === "resolved"
                        }
                        onClick={() => void handleRunMatching(item.id)}
                      >
                        <Sparkles className="w-4 h-4 mr-1.5" />
                        Find matches
                      </Button>
                      {item.status !== "resolved" && (
                        <Link to={`/post-item/${item.id}`}>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busyId === item.id}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                        </Link>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:text-red-700 hover:bg-red-50"
                        disabled={busyId === item.id}
                        onClick={() => void handleDelete(item.id, item.title)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </>
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoCard({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="bg-orange-50 rounded-xl p-4 border border-orange-200">
      <div className="flex items-center gap-3">
        {icon}
        <div className="min-w-0">
          <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold">
            {label}
          </p>
          <p className="font-semibold text-gray-900 truncate">{children}</p>
        </div>
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className="bg-white rounded-xl shadow-md border border-gray-200 py-5 px-4">
      <p className={`text-3xl font-bold ${tone}`}>{value}</p>
      <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold mt-1">
        {label}
      </p>
    </div>
  );
}
