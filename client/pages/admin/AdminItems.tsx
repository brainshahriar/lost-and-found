import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MoreHorizontal, Search } from "lucide-react";
import {
  ITEM_CATEGORIES,
  categoryLabel,
  type AdminItemRecord,
  type Paginated,
} from "@shared/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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
} from "@/components/admin/AdminUI";
import {
  adminQueryString,
  useAdminMutation,
  useAdminQuery,
} from "@/lib/admin-api";
import { categoryIcon, formatDate } from "@/lib/format";

export default function AdminItems() {
  const mutate = useAdminMutation();
  const [dialog, confirm] = useConfirm();

  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, error, loading, reload } = useAdminQuery<
    Paginated<AdminItemRecord>
  >(`/api/admin/items${adminQueryString({ q, type, status, category, page })}`);

  const setStatusFor = async (
    item: AdminItemRecord,
    next: "open" | "resolved",
  ) => {
    setNotice(null);
    setActionError(null);
    const result = await mutate(`/api/admin/items/${item.id}`, "PATCH", {
      status: next,
    });
    if (!result.ok)
      return setActionError(result.error ?? "Could not update the report");
    setNotice(
      next === "resolved"
        ? `Marked "${item.title}" as recovered`
        : `Reopened "${item.title}"`,
    );
    reload();
  };

  const remove = async (item: AdminItemRecord) => {
    setNotice(null);
    setActionError(null);
    const ok = await confirm({
      title: "Delete this report?",
      description: (
        <>
          <strong>{item.title}</strong> by {item.reporterEmail} will be removed,
          with its {item.matchCount} match suggestion(s). Use this for spam or
          inappropriate posts. It cannot be undone.
        </>
      ),
      confirmLabel: "Delete report",
      destructive: true,
    });
    if (!ok) return;
    const result = await mutate(`/api/admin/items/${item.id}`, "DELETE");
    if (!result.ok)
      return setActionError(result.error ?? "Could not delete the report");
    setNotice(`Deleted "${item.title}"`);
    reload();
  };

  const filter = (setter: (v: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };

  return (
    <>
      {dialog}
      <PageHeader
        title="Reports"
        description="Every lost and found report — moderate spam, or close a case handed in at the desk"
      />

      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] mb-4">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, description or location"
            className="pl-9 bg-white"
            aria-label="Search reports"
          />
        </div>
        <Select value={type} onValueChange={filter(setType)}>
          <SelectTrigger
            className="sm:w-32 bg-white"
            aria-label="Filter by type"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Lost &amp; found</SelectItem>
            <SelectItem value="lost">Lost</SelectItem>
            <SelectItem value="found">Found</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={filter(setStatus)}>
          <SelectTrigger
            className="sm:w-36 bg-white"
            aria-label="Filter by status"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="lost">Open · lost</SelectItem>
            <SelectItem value="found">Open · found</SelectItem>
            <SelectItem value="resolved">Recovered</SelectItem>
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={filter(setCategory)}>
          <SelectTrigger
            className="sm:w-40 bg-white"
            aria-label="Filter by category"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {ITEM_CATEGORIES.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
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
                <th className="text-left font-medium px-4 py-3">Report</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-left font-medium px-4 py-3">Reported by</th>
                <th className="text-left font-medium px-4 py-3">Date</th>
                <th className="text-right font-medium px-4 py-3">Matches</th>
                <th className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data?.rows.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50/60">
                  <td className="px-4 py-3 max-w-sm">
                    <div className="flex items-start gap-2">
                      <span aria-hidden="true">
                        {categoryIcon(item.category)}
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={`/item/${item.id}`}
                          className="font-medium text-gray-900 hover:text-orange-700 hover:underline line-clamp-1"
                        >
                          {item.title}
                        </Link>
                        <p className="text-gray-500 text-xs">
                          {categoryLabel(item.category)} · {item.location}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Pill tone={item.type === "lost" ? "red" : "green"}>
                        {item.type === "lost" ? "Lost" : "Found"}
                      </Pill>
                      {item.status === "resolved" && (
                        <Pill tone="blue">Recovered</Pill>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-gray-900">{item.reportedByName}</p>
                    <p className="text-gray-500 text-xs">
                      {item.reporterEmail}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                    {formatDate(item.date)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {item.matchCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Actions for ${item.title}`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/item/${item.id}`}>View report</Link>
                        </DropdownMenuItem>
                        {item.status === "resolved" ? (
                          <DropdownMenuItem
                            onSelect={() => setStatusFor(item, "open")}
                          >
                            Reopen report
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            onSelect={() => setStatusFor(item, "resolved")}
                          >
                            Mark as recovered
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-red-600 focus:text-red-700"
                          onSelect={() => remove(item)}
                        >
                          Delete report…
                        </DropdownMenuItem>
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
                    No reports match these filters.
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
