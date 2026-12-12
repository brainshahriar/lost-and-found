import { useEffect, useState } from "react";
import { MoreHorizontal, Search } from "lucide-react";
import type { AdminUserRecord, Paginated } from "@shared/api";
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
import { useAuth } from "@/context/AuthContext";
import {
  adminQueryString,
  useAdminMutation,
  useAdminQuery,
} from "@/lib/admin-api";
import { formatDate, formatRelative } from "@/lib/format";

export default function AdminUsers() {
  const { currentUser } = useAuth();
  const mutate = useAdminMutation();
  const [dialog, confirm] = useConfirm();

  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Debounce the search box so typing doesn't fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, error, loading, reload } = useAdminQuery<
    Paginated<AdminUserRecord>
  >(`/api/admin/users${adminQueryString({ q, role, status, page })}`);

  const run = async (
    user: AdminUserRecord,
    change:
      | { role?: "admin" | "student"; status?: "active" | "suspended" }
      | "delete",
  ) => {
    setNotice(null);
    setActionError(null);

    if (change === "delete") {
      const ok = await confirm({
        title: `Delete ${user.fullName}?`,
        description: (
          <>
            This permanently removes <strong>{user.email}</strong> and their{" "}
            {user.reportCount} report(s), together with every match those
            reports are part of. It cannot be undone.
          </>
        ),
        confirmLabel: "Delete account",
        destructive: true,
      });
      if (!ok) return;
      const result = await mutate(`/api/admin/users/${user.id}`, "DELETE");
      if (!result.ok)
        return setActionError(result.error ?? "Could not delete the account");
      setNotice(`Deleted ${user.email}`);
      return reload();
    }

    if (change.status === "suspended") {
      const ok = await confirm({
        title: `Suspend ${user.fullName}?`,
        description:
          "They are signed out immediately and cannot sign in again until reactivated. Their reports stay visible.",
        confirmLabel: "Suspend",
        destructive: true,
      });
      if (!ok) return;
    }

    const result = await mutate(`/api/admin/users/${user.id}`, "PATCH", change);
    if (!result.ok)
      return setActionError(result.error ?? "Could not update the account");
    setNotice(`Updated ${user.email}`);
    reload();
  };

  return (
    <>
      {dialog}
      <PageHeader
        title="Users"
        description="Everyone with an account: change roles, suspend misuse, or remove an account"
      />

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email"
            className="pl-9 bg-white"
            aria-label="Search users"
          />
        </div>
        <Select
          value={role}
          onValueChange={(v) => {
            setRole(v);
            setPage(1);
          }}
        >
          <SelectTrigger
            className="sm:w-40 bg-white"
            aria-label="Filter by role"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            <SelectItem value="admin">Admins</SelectItem>
            <SelectItem value="student">Students</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        >
          <SelectTrigger
            className="sm:w-40 bg-white"
            aria-label="Filter by status"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="suspended">Suspended</SelectItem>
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
                <th className="text-left font-medium px-4 py-3">User</th>
                <th className="text-left font-medium px-4 py-3">Role</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-right font-medium px-4 py-3">Reports</th>
                <th className="text-left font-medium px-4 py-3">Joined</th>
                <th className="text-left font-medium px-4 py-3">
                  Last sign-in
                </th>
                <th className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data?.rows.map((user) => {
                const isSelf = user.id === currentUser?.id;
                return (
                  <tr key={user.id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {user.avatarUrl ? (
                          <img
                            src={user.avatarUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center text-xs font-semibold">
                            {user.fullName.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900 truncate">
                            {user.fullName}
                            {isSelf && (
                              <span className="text-gray-500 font-normal">
                                {" "}
                                (you)
                              </span>
                            )}
                          </p>
                          <p className="text-gray-500 truncate">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Pill tone={user.role === "admin" ? "violet" : "gray"}>
                        {user.role === "admin" ? "Admin" : "Student"}
                      </Pill>
                    </td>
                    <td className="px-4 py-3">
                      <Pill tone={user.status === "active" ? "green" : "red"}>
                        {user.status === "active" ? "Active" : "Suspended"}
                      </Pill>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className="text-gray-900">{user.reportCount}</span>
                      {user.reportCount > 0 && (
                        <span className="text-gray-500 text-xs block">
                          {user.openReportCount} open ·{" "}
                          {user.resolvedReportCount} recovered
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {formatDate(user.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {user.lastLoginAt
                        ? formatRelative(user.lastLoginAt)
                        : "Never"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isSelf}
                            aria-label={`Actions for ${user.email}`}
                            title={
                              isSelf
                                ? "You cannot change your own account here"
                                : undefined
                            }
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {user.role === "student" ? (
                            <DropdownMenuItem
                              onSelect={() => run(user, { role: "admin" })}
                            >
                              Make admin
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              onSelect={() => run(user, { role: "student" })}
                            >
                              Remove admin role
                            </DropdownMenuItem>
                          )}
                          {user.status === "active" ? (
                            <DropdownMenuItem
                              onSelect={() =>
                                run(user, { status: "suspended" })
                              }
                            >
                              Suspend account
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              onSelect={() => run(user, { status: "active" })}
                            >
                              Reactivate account
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-red-600 focus:text-red-700"
                            onSelect={() => run(user, "delete")}
                          >
                            Delete account…
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
              {data && data.rows.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-gray-500"
                  >
                    No users match these filters.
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
