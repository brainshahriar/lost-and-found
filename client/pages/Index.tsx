import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useItems } from "@/context/ItemsContext";
import ItemCard from "@/components/ItemCard";
import { ITEM_CATEGORIES, type ItemType } from "@shared/api";
import { categoryIcon } from "@/lib/format";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogOut,
  Package,
  PackageSearch,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import SiteHeader from "@/components/SiteHeader";

type TypeFilter = "all" | ItemType;

export default function Index() {
  const { isAuthenticated, currentUser, logout } = useAuth();
  const {
    items,
    total,
    stats,
    loadingItems,
    loadingMore,
    error,
    loadItems,
    loadMore,
  } = useItems();

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [category, setCategory] = useState("");

  // Debounced so typing in the search box doesn't fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadItems({
        q: query.trim() || undefined,
        type: typeFilter === "all" ? undefined : typeFilter,
        category: category ? (category as never) : undefined,
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [query, typeFilter, category, loadItems]);

  const isFiltered = Boolean(query.trim() || typeFilter !== "all" || category);

  const clearFilters = () => {
    setQuery("");
    setTypeFilter("all");
    setCategory("");
  };

  // Share of reports that ended in a reunion — the number that actually says
  // whether the portal works, so it gets its own callout once there is data.
  const recoveryRate =
    stats.total > 0 ? Math.round((stats.resolved / stats.total) * 100) : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <SiteHeader />

      {/* Hero */}
      <div className="relative overflow-hidden">
        {/* Soft colour washes behind the hero — decorative only. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-orange-200/40 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 right-0 w-80 h-80 rounded-full bg-amber-200/40 blur-3xl"
        />

        <div className="relative max-w-6xl mx-auto px-6 pt-20 pb-12">
          <div className="text-center">
            <div className="inline-flex items-center gap-2 bg-white/70 backdrop-blur border border-orange-200 text-orange-700 text-sm font-medium px-4 py-1.5 rounded-full mb-6 shadow-sm">
              <Sparkles className="w-4 h-4" />
              University Lost &amp; Found Platform
            </div>
            <h2 className="text-4xl sm:text-5xl font-bold text-gray-900 mb-6 leading-tight">
              Lost Something on Campus?{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-500 to-red-500">
                We'll Help You To Find It
              </span>
            </h2>
            <p className="text-lg sm:text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
              Report lost or found items, search everything reported on campus,
              and let our matching algorithm connect you with what you're
              looking for.
            </p>

            <div className="flex flex-wrap justify-center gap-4 mb-6">
              {isAuthenticated ? (
                <>
                  <Link to="/post-item">
                    <Button
                      size="lg"
                      className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-lg shadow-lg shadow-orange-500/20"
                    >
                      Report an Item
                      <ArrowRight className="w-5 h-5 ml-2" />
                    </Button>
                  </Link>
                  <Link to="/dashboard">
                    <Button
                      size="lg"
                      variant="outline"
                      className="text-lg bg-white/60"
                    >
                      Go to Dashboard
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/register">
                    <Button
                      size="lg"
                      className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-lg shadow-lg shadow-orange-500/20"
                    >
                      Create Account
                      <ArrowRight className="w-5 h-5 ml-2" />
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button
                      size="lg"
                      variant="outline"
                      className="text-lg bg-white/60"
                    >
                      Sign In
                    </Button>
                  </Link>
                </>
              )}
            </div>

            {stats.resolved > 0 && (
              <p className="inline-flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 px-4 py-2 rounded-full mb-14">
                <TrendingUp className="w-4 h-4 flex-shrink-0" />
                {/* One text node, so the flex row can't squeeze the number apart. */}
                <span>
                  <strong>{stats.resolved}</strong> item
                  {stats.resolved === 1 ? "" : "s"} already reunited — a{" "}
                  {recoveryRate}% recovery rate
                </span>
              </p>
            )}
            {stats.resolved === 0 && <div className="mb-14" />}

            {/* Live counts straight from the database */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mx-auto mb-20">
              <StatTile
                label="Total Reports"
                value={stats.total}
                tone="text-gray-900"
                icon={<Package className="w-4 h-4" />}
              />
              <StatTile
                label="Still Lost"
                value={stats.lost}
                tone="text-red-600"
                icon={<AlertTriangle className="w-4 h-4" />}
              />
              <StatTile
                label="Awaiting Owner"
                value={stats.found}
                tone="text-amber-600"
                icon={<PackageSearch className="w-4 h-4" />}
              />
              <StatTile
                label="Recovered"
                value={stats.resolved}
                tone="text-green-600"
                icon={<CheckCircle2 className="w-4 h-4" />}
              />
            </div>

            {/* How it works — the three steps of the recovery flow, in order */}
            <div className="max-w-5xl mx-auto">
              <h3 className="text-2xl font-bold text-gray-900 mb-2">
                How it works
              </h3>
              <p className="text-gray-500 mb-10">
                Three steps from lost to found
              </p>

              <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8">
                {/* Connecting line behind the step cards on wide screens. */}
                <div
                  aria-hidden="true"
                  className="hidden md:block absolute top-6 left-[16%] right-[16%] h-0.5 bg-gradient-to-r from-red-200 via-amber-200 to-green-200"
                />

                <StepCard
                  step={1}
                  accent="bg-red-500"
                  icon={<AlertTriangle className="w-6 h-6 text-red-500" />}
                  iconBg="bg-red-50"
                  title="Report It"
                  body="Post what you lost or found with the category, location and date."
                />
                <StepCard
                  step={2}
                  accent="bg-amber-500"
                  icon={<Sparkles className="w-6 h-6 text-amber-500" />}
                  iconBg="bg-amber-50"
                  title="We Match It"
                  body="Every report is scored against the opposite side automatically, with reasons you can read."
                />
                <StepCard
                  step={3}
                  accent="bg-green-500"
                  icon={<CheckCircle2 className="w-6 h-6 text-green-500" />}
                  iconBg="bg-green-50"
                  title="Get It Back"
                  body="Confirm the match to unlock contact details and arrange the handover."
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Browse Reports */}
      <div className="max-w-6xl mx-auto px-6 pb-20">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h3 className="text-3xl font-bold text-gray-900">Browse Reports</h3>
            <p className="text-gray-600 mt-1">
              {loadingItems
                ? "Searching…"
                : `${total} report${total === 1 ? "" : "s"}${
                    isFiltered ? " match your filters" : " on campus"
                  }`}
            </p>
          </div>
          {isAuthenticated && (
            <Link to="/post-item">
              <Button className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600">
                Report an Item
              </Button>
            </Link>
          )}
        </div>

        {/* Search & Filters */}
        <div className="bg-white rounded-2xl shadow-md border border-gray-200 p-4 mb-8">
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by title, description or location…"
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition"
              />
            </div>

            <div className="flex gap-2">
              {(["all", "lost", "found"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTypeFilter(value)}
                  className={`px-4 py-2.5 rounded-lg text-sm font-semibold border-2 transition capitalize ${
                    typeFilter === value
                      ? "border-orange-500 bg-orange-50 text-orange-700"
                      : "border-gray-200 text-gray-600 hover:border-gray-300"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition bg-white text-sm"
            >
              <option value="">All categories</option>
              {ITEM_CATEGORIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {categoryIcon(option.value)} {option.label}
                </option>
              ))}
            </select>
          </div>

          {/* Active filters, each individually removable. */}
          {isFiltered && (
            <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-gray-100">
              <span className="text-xs text-gray-500 uppercase tracking-wide font-semibold">
                Filtering by
              </span>
              {query.trim() && (
                <FilterChip
                  label={`"${query.trim()}"`}
                  onClear={() => setQuery("")}
                />
              )}
              {typeFilter !== "all" && (
                <FilterChip
                  label={typeFilter}
                  onClear={() => setTypeFilter("all")}
                />
              )}
              {category && (
                <FilterChip
                  label={
                    ITEM_CATEGORIES.find((c) => c.value === category)?.label ??
                    category
                  }
                  onClear={() => setCategory("")}
                />
              )}
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs text-gray-500 hover:text-gray-700 underline ml-1"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {!isAuthenticated && items.length > 0 && (
          <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 mb-6 text-sm text-orange-800 flex items-start gap-3">
            <Sparkles className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <p>
              <Link to="/login" className="font-semibold underline">
                Sign in
              </Link>{" "}
              to see contact details and report your own items.
            </p>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 text-sm text-red-700">
            {error}
          </div>
        )}

        {loadingItems ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 text-orange-600 animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-md p-12 border border-gray-200 text-center">
            <PackageSearch className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h4 className="text-xl font-bold text-gray-900 mb-2">
              {isFiltered ? "No matching reports" : "No reports yet"}
            </h4>
            <p className="text-gray-500 mb-6">
              {isFiltered
                ? "Try a different search term, or widen your filters."
                : "Be the first to report a lost or found item on campus."}
            </p>
            {isFiltered ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              isAuthenticated && (
                <Link to="/post-item">
                  <Button className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600">
                    Report an Item
                  </Button>
                </Link>
              )
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
            {items.length < total && (
              <div className="flex flex-col items-center gap-2 mt-10">
                <Button
                  variant="outline"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                >
                  {loadingMore && (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  )}
                  Load more reports
                </Button>
                <p className="text-xs text-gray-500">
                  Showing {items.length} of {total}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <footer className="bg-gray-900 text-white py-12">
        <div className="max-w-6xl mx-auto px-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 mb-8">
            <div className="flex items-center gap-2">
              <Package className="w-6 h-6 text-orange-400" />
              <span className="font-bold">Lost &amp; Found Portal</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-gray-400">
              <Link to="/" className="hover:text-white transition">
                Browse
              </Link>
              {isAuthenticated ? (
                <>
                  <Link to="/post-item" className="hover:text-white transition">
                    Report an Item
                  </Link>
                  <Link to="/dashboard" className="hover:text-white transition">
                    Dashboard
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/login" className="hover:text-white transition">
                    Sign In
                  </Link>
                  <Link to="/register" className="hover:text-white transition">
                    Create Account
                  </Link>
                </>
              )}
            </div>
          </div>
          <p className="text-gray-400 text-sm text-center mb-6">
            North South University campus lost and found platform. Report,
            search, and recover.
          </p>
          <div className="border-t border-gray-800 pt-6 text-center text-gray-500 text-sm">
            <p>&copy; 2026 NSU Lost &amp; Found. North South University.</p>
            <Link
              to="/credits"
              className="inline-block mt-2 text-gray-500 hover:text-gray-300 underline underline-offset-2"
            >
              Sample photo credits
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function StatTile({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl shadow-md border border-gray-200 py-5 px-4 hover:shadow-lg transition">
      <div className={`flex items-center justify-center gap-1.5 mb-1 ${tone}`}>
        {icon}
        <p className="text-3xl font-bold">{value}</p>
      </div>
      <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold">
        {label}
      </p>
    </div>
  );
}

function StepCard({
  step,
  accent,
  icon,
  iconBg,
  title,
  body,
}: {
  step: number;
  accent: string;
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  body: string;
}) {
  return (
    <div className="relative bg-white rounded-2xl shadow-md p-8 border border-gray-200 hover:shadow-xl transition">
      {/* Step number sits on the connecting line. */}
      <div
        className={`absolute -top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full ${accent} text-white text-sm font-bold flex items-center justify-center ring-4 ring-white`}
      >
        {step}
      </div>
      <div
        className={`w-12 h-12 ${iconBg} rounded-xl flex items-center justify-center mb-4 mx-auto mt-2`}
      >
        {icon}
      </div>
      <h4 className="text-lg font-bold text-gray-900 mb-2">{title}</h4>
      <p className="text-gray-600 text-sm">{body}</p>
    </div>
  );
}

function FilterChip({
  label,
  onClear,
}: {
  label: string;
  onClear: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 bg-orange-50 border border-orange-200 text-orange-700 text-xs font-medium px-2.5 py-1 rounded-full capitalize">
      {label}
      <button
        type="button"
        onClick={onClear}
        className="hover:text-orange-900"
        aria-label={`Remove ${label} filter`}
      >
        <X className="w-3 h-3" />
      </button>
    </span>
  );
}
