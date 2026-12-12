import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCheck, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import type { NotificationRecord, NotificationsResponse } from "@shared/api";
import { Button } from "@/components/ui/button";
import SiteHeader from "@/components/SiteHeader";
import { notificationIcon } from "@/components/notification-icons";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Every notification, newest first, 15 to a page. */
export default function Notifications() {
  const { isAuthenticated, authLoading, token } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate("/login");
  }, [authLoading, isAuthenticated, navigate]);

  const load = useCallback(async () => {
    if (!token) return;
    const result = await apiRequest<NotificationsResponse>(
      `/api/notifications?page=${page}`,
      {
        token,
      },
    );
    if (result.ok && result.data) {
      setData(result.data);
      setError(null);
    } else {
      setError(result.error ?? "Could not load notifications");
    }
  }, [page, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (notification: NotificationRecord) => {
    if (!notification.read) {
      await apiRequest(`/api/notifications/${notification.id}/read`, {
        method: "POST",
        token,
      });
    }
    if (notification.link) navigate(notification.link);
    else void load();
  };

  const markAll = async () => {
    await apiRequest("/api/notifications/read-all", { method: "POST", token });
    void load();
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <SiteHeader />
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
            {data && (
              <p className="text-sm text-gray-500 mt-1">
                {data.unread > 0
                  ? `${data.unread} unread`
                  : "You're all caught up"}
              </p>
            )}
          </div>
          {data && data.unread > 0 && (
            <Button variant="outline" size="sm" onClick={markAll}>
              <CheckCheck className="w-4 h-4 mr-1" />
              Mark all read
            </Button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 mb-4">
            {error}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {!data ? (
            <div className="flex justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : data.rows.length === 0 ? (
            <p className="text-center text-gray-500 py-16 px-6">
              No notifications yet. Report an item and you'll be told here as
              soon as a possible match turns up.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.rows.map((notification) => {
                const { Icon, tone } = notificationIcon(notification.type);
                return (
                  <li key={notification.id}>
                    <button
                      onClick={() => void open(notification)}
                      className={cn(
                        "w-full text-left px-5 py-4 flex gap-4 hover:bg-gray-50 transition-colors",
                        !notification.read && "bg-orange-50/50",
                      )}
                    >
                      <span
                        className={cn(
                          "w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0",
                          tone,
                        )}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-3">
                          <span
                            className={cn(
                              "text-gray-900",
                              !notification.read && "font-semibold",
                            )}
                          >
                            {notification.title}
                          </span>
                          <span className="text-xs text-gray-400 whitespace-nowrap mt-0.5">
                            {formatRelative(notification.createdAt)}
                          </span>
                        </span>
                        <span className="block text-sm text-gray-600 mt-1">
                          {notification.body}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {data && data.total > data.pageSize && (
          <div className="flex items-center justify-center gap-2 mt-4 text-sm text-gray-500">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="tabular-nums">
              {page} / {pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
