import { useState } from "react";
import type {
  AdminActionRecord,
  AdminTargetType,
  Paginated,
} from "@shared/api";
import {
  Banner,
  LoadingBlock,
  PageHeader,
  Pager,
  Pill,
  type PillTone,
} from "@/components/admin/AdminUI";
import { useAdminQuery } from "@/lib/admin-api";

const TARGET_TONE: Record<AdminTargetType, PillTone> = {
  user: "violet",
  item: "orange",
  match: "blue",
  system: "gray",
};

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The audit log: every change made from the admin dashboard, newest first. */
export default function AdminActivity() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useAdminQuery<Paginated<AdminActionRecord>>(
    `/api/admin/activity?page=${page}`,
  );

  return (
    <>
      <PageHeader
        title="Activity log"
        description="Every change made from this dashboard — recorded in the same transaction as the change itself"
      />

      {error && <Banner tone="error">{error}</Banner>}

      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        {!data && loading ? (
          <LoadingBlock />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="text-left font-medium px-4 py-3">When</th>
                <th className="text-left font-medium px-4 py-3">Admin</th>
                <th className="text-left font-medium px-4 py-3">Action</th>
                <th className="text-left font-medium px-4 py-3">
                  What happened
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data?.rows.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap tabular-nums">
                    {formatTimestamp(entry.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-gray-900 whitespace-nowrap">
                    {entry.adminEmail}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={TARGET_TONE[entry.targetType]}>
                      {entry.action}
                    </Pill>
                  </td>
                  <td className="px-4 py-3 text-gray-800">{entry.summary}</td>
                </tr>
              ))}
              {data && data.rows.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-12 text-center text-gray-500"
                  >
                    Nothing yet. Role changes, suspensions, deletions and match
                    overrides appear here.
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
