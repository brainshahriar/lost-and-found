import { RequestHandler } from "express";
import type { NotificationsResponse } from "../../shared/api";
import {
  countUnread,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../db/notifications-repo";
import { pagination, routeParam, sendServerError } from "../lib/http";

// GET /api/notifications — newest first, with the unread total for the badge
export const handleListNotifications: RequestHandler = async (req, res) => {
  try {
    const { page, pageSize, limit, offset } = pagination(
      req.query as Record<string, unknown>,
      15,
    );
    const { rows, total, unread } = await listNotifications(
      req.authUser!.userId,
      limit,
      offset,
    );
    const response: NotificationsResponse = {
      rows,
      total,
      unread,
      page,
      pageSize,
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to load notifications", error);
  }
};

// GET /api/notifications/unread-count — polled by the bell, so it stays tiny
export const handleUnreadCount: RequestHandler = async (req, res) => {
  try {
    return res
      .status(200)
      .json({ unread: await countUnread(req.authUser!.userId) });
  } catch (error) {
    return sendServerError(res, "Failed to count notifications", error);
  }
};

// POST /api/notifications/:id/read
export const handleMarkRead: RequestHandler = async (req, res) => {
  try {
    const ok = await markNotificationRead(
      req.authUser!.userId,
      routeParam(req.params.id),
    );
    if (!ok) return res.status(404).json({ error: "Notification not found" });
    return res.status(200).json({ ok: true });
  } catch (error) {
    return sendServerError(res, "Failed to update notification", error);
  }
};

// POST /api/notifications/read-all
export const handleMarkAllRead: RequestHandler = async (req, res) => {
  try {
    const updated = await markAllNotificationsRead(req.authUser!.userId);
    return res.status(200).json({ ok: true, updated });
  } catch (error) {
    return sendServerError(res, "Failed to update notifications", error);
  }
};
