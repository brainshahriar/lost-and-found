import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CheckCheck, Loader2 } from "lucide-react";
import type { NotificationRecord, NotificationsResponse } from "@shared/api";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { notificationIcon } from "@/components/notification-icons";

/** How often the unread badge refreshes while the tab is visible. */
const POLL_MS = 30_000;

/**
 * The bell in the header.
 *
 * It polls a tiny endpoint for the unread count instead of holding a socket
 * open: plain HTTP works on every free host (including ones that sleep idle
 * services), and polling pauses while the tab is hidden.
 */
export default function NotificationBell() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[] | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshCount = useCallback(async () => {
    if (!token) return;
    const result = await apiRequest<{ unread: number }>(
      "/api/notifications/unread-count",
      { token },
    );
    if (result.ok && result.data) setUnread(result.data.unread);
  }, [token]);

  useEffect(() => {
    void refreshCount();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshCount();
    }, POLL_MS);
    const onVisible = () =>
      document.visibilityState === "visible" && void refreshCount();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshCount]);

  const loadList = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const result = await apiRequest<NotificationsResponse>(
      "/api/notifications?pageSize=8",
      {
        token,
      },
    );
    if (result.ok && result.data) {
      setItems(result.data.rows);
      setUnread(result.data.unread);
    }
    setLoading(false);
  }, [token]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void loadList();
  };

  const openNotification = async (notification: NotificationRecord) => {
    setOpen(false);
    if (!notification.read) {
      setUnread((count) => Math.max(0, count - 1));
      void apiRequest(`/api/notifications/${notification.id}/read`, {
        method: "POST",
        token,
      });
    }
    navigate(notification.link ?? "/notifications");
  };

  const markAllRead = async () => {
    await apiRequest("/api/notifications/read-all", { method: "POST", token });
    setUnread(0);
    setItems((current) => current?.map((n) => ({ ...n, read: true })) ?? null);
  };

  if (!token) return null;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative"
          aria-label={
            unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
          }
        >
          <Bell className="w-5 h-5" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[1.125rem] h-[1.125rem] px-1 rounded-full bg-red-600 text-white text-[0.65rem] font-bold leading-[1.125rem] text-center">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <p className="font-semibold text-gray-900">Notifications</p>
          {unread > 0 && (
            <button
              onClick={markAllRead}
              className="text-xs text-orange-700 hover:underline inline-flex items-center gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>

        <div className="max-h-96 overflow-y-auto">
          {loading && !items ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
            </div>
          ) : items && items.length > 0 ? (
            <ul className="divide-y divide-gray-50">
              {items.map((notification) => {
                const { Icon, tone } = notificationIcon(notification.type);
                return (
                  <li key={notification.id}>
                    <button
                      onClick={() => openNotification(notification)}
                      className={cn(
                        "w-full text-left px-4 py-3 flex gap-3 hover:bg-gray-50 transition-colors",
                        !notification.read && "bg-orange-50/50",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0",
                          tone,
                        )}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start gap-2">
                          <span
                            className={cn(
                              "text-sm text-gray-900 line-clamp-2",
                              !notification.read && "font-semibold",
                            )}
                          >
                            {notification.title}
                          </span>
                          {!notification.read && (
                            <span
                              className="mt-1.5 w-2 h-2 rounded-full bg-orange-500 flex-shrink-0"
                              aria-label="Unread"
                            />
                          )}
                        </span>
                        <span className="block text-xs text-gray-500 line-clamp-2 mt-0.5">
                          {notification.body}
                        </span>
                        <span className="block text-xs text-gray-400 mt-1">
                          {formatRelative(notification.createdAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-gray-500 text-center py-10 px-6">
              No notifications yet. You'll hear here as soon as a possible match
              turns up.
            </p>
          )}
        </div>

        <Link
          to="/notifications"
          onClick={() => setOpen(false)}
          className="block text-center text-sm font-medium text-orange-700 hover:bg-gray-50 py-2.5 border-t border-gray-100"
        >
          See all notifications
        </Link>
      </PopoverContent>
    </Popover>
  );
}
