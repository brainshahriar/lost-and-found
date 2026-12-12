import { RequestHandler } from "express";
import {
  CreateItemRequest,
  CreateItemResponse,
  ItemResponse,
  ItemSearchParams,
  ItemStatus,
  ItemType,
  ItemsResponse,
  UpdateItemRequest,
  UpdateItemResponse,
  isItemCategory,
} from "../../shared/api";
import {
  deleteItemOwnedBy,
  deleteItemPhoto,
  findItemById,
  getItemPhoto,
  getItemStats,
  insertItem,
  listItems,
  listItemsByUser,
  setItemPhoto,
  toItemRecord,
  updateItem,
} from "../db/items-repo";
import { withTransaction } from "../db/postgres";
import { parsePhotoDataUrl, type ParsedPhoto } from "../lib/photos";
import { findUserById } from "../db/users-repo";
import { toMatchRecord } from "../db/matches-repo";
import { queryParam, routeParam, sendServerError } from "../lib/http";
import { runMatchesForItem } from "../lib/match-service";

function parseSearchParams(query: Record<string, unknown>): ItemSearchParams {
  const type = queryParam(query.type);
  const status = queryParam(query.status);
  const category = queryParam(query.category);
  const page = Number(queryParam(query.page) ?? "1");
  const limit = Number(queryParam(query.limit) ?? "24");

  return {
    q: queryParam(query.q),
    type: type === "lost" || type === "found" ? (type as ItemType) : undefined,
    status:
      status === "lost" || status === "found" || status === "resolved"
        ? (status as ItemStatus)
        : undefined,
    category: category && isItemCategory(category) ? category : undefined,
    dateFrom: queryParam(query.dateFrom),
    dateTo: queryParam(query.dateTo),
    page: Number.isFinite(page) ? page : 1,
    limit: Number.isFinite(limit) ? limit : 24,
  };
}

interface ItemFields {
  title: string;
  description: string;
  category: string;
  location: string;
  date: string;
}

/**
 * Validates the fields shared by report-creation and report-editing.
 * Returns the first problem found, or null when everything checks out - used
 * by both handleCreateItem and handleUpdateItem so the two can never drift.
 */
function validateItemFields(fields: ItemFields): string | null {
  if (
    !fields.title ||
    !fields.description ||
    !fields.location ||
    !fields.date
  ) {
    return "title, description, location and date are required";
  }
  if (!isItemCategory(fields.category)) {
    return "Please choose a valid category";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date)) {
    return "date must be in YYYY-MM-DD format";
  }
  if (fields.date > new Date().toISOString().slice(0, 10)) {
    return "date cannot be in the future";
  }
  return null;
}
// GET /api/items — public feed with search, filters and pagination
export const handleListItems: RequestHandler = async (req, res) => {
  try {
    const includeContact = Boolean(req.authUser);
    const { rows, total } = await listItems(
      parseSearchParams(req.query as Record<string, unknown>),
    );

    const response: ItemsResponse = {
      items: rows.map((row) => toItemRecord(row, includeContact)),
      total,
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to load items", error);
  }
};

// GET /api/items/stats — counts for the landing page
export const handleItemStats: RequestHandler = async (_req, res) => {
  try {
    return res.status(200).json(await getItemStats());
  } catch (error) {
    return sendServerError(res, "Failed to load stats", error);
  }
};

// GET /api/items/my — the signed-in student's own reports
export const handleMyItems: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const rows = await listItemsByUser(userId);

    const response: ItemsResponse = {
      items: rows.map((row) => toItemRecord(row, true)),
      total: rows.length,
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to load your items", error);
  }
};

// GET /api/items/:id
export const handleGetItem: RequestHandler = async (req, res) => {
  try {
    const row = await findItemById(routeParam(req.params.id));
    if (!row) {
      return res.status(404).json({ error: "Item not found" });
    }

    const response: ItemResponse = {
      item: toItemRecord(row, Boolean(req.authUser)),
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to load item", error);
  }
};

// POST /api/items - report a lost or found item, then match it immediately
export const handleCreateItem: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const reporter = await findUserById(userId);
    if (!reporter) {
      return res.status(404).json({ error: "User not found" });
    }

    const body = (req.body ?? {}) as CreateItemRequest;
    const type = body.type;
    const fields: ItemFields = {
      title: (body.title ?? "").trim(),
      description: (body.description ?? "").trim(),
      category: (body.category ?? "").trim(),
      location: (body.location ?? "").trim(),
      date: (body.date ?? "").trim(),
    };

    if (type !== "lost" && type !== "found") {
      return res.status(400).json({ error: "type must be lost or found" });
    }
    const fieldError = validateItemFields(fields);
    if (fieldError) {
      return res.status(400).json({ error: fieldError });
    }

    let photo: ParsedPhoto | null = null;
    if (body.photo) {
      const parsed = parsePhotoDataUrl(body.photo);
      if ("error" in parsed)
        return res.status(400).json({ error: parsed.error });
      photo = parsed;
    }

    // The report and its photo are saved together or not at all.
    const created = await withTransaction(async () => {
      const row = await insertItem({
        type,
        ...fields,
        contactEmail: reporter.email,
        contactPhone: queryParam(body.contactPhone),
        reportedBy: userId,
      });
      if (photo) await setItemPhoto(row.id, photo.mime, photo.data);
      return row.id;
    });

    const item = (await findItemById(created))!;
    const matches = await runMatchesForItem(item.id);

    const response: CreateItemResponse = {
      item: toItemRecord(item, true),
      matches: matches.map((row) => toMatchRecord(row, userId)),
    };
    return res.status(201).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to report item", error);
  }
};

// PUT /api/items/:id - edit your own report, then re-run matching
export const handleUpdateItem: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const existing = await findItemById(routeParam(req.params.id));
    if (!existing) {
      return res.status(404).json({ error: "Item not found" });
    }
    if (existing.reported_by !== userId) {
      return res
        .status(403)
        .json({ error: "You can only edit your own reports" });
    }
    if (existing.status === "resolved") {
      return res
        .status(409)
        .json({
          error: "This report is already resolved and can no longer be edited",
        });
    }

    const body = (req.body ?? {}) as UpdateItemRequest;
    const fields: ItemFields = {
      title: (body.title ?? "").trim(),
      description: (body.description ?? "").trim(),
      category: (body.category ?? "").trim(),
      location: (body.location ?? "").trim(),
      date: (body.date ?? "").trim(),
    };

    const fieldError = validateItemFields(fields);
    if (fieldError) {
      return res.status(400).json({ error: fieldError });
    }

    let photo: ParsedPhoto | null = null;
    if (body.photo) {
      const parsed = parsePhotoDataUrl(body.photo);
      if ("error" in parsed)
        return res.status(400).json({ error: parsed.error });
      photo = parsed;
    }

    await withTransaction(async () => {
      await updateItem(existing.id, {
        ...fields,
        contactPhone: queryParam(body.contactPhone),
      });
      if (photo) await setItemPhoto(existing.id, photo.mime, photo.data);
      else if (body.removePhoto) await deleteItemPhoto(existing.id);
    });

    const updated = (await findItemById(existing.id))!;
    const matches = await runMatchesForItem(updated.id);

    const response: UpdateItemResponse = {
      item: toItemRecord(updated, true),
      matches: matches.map((row) => toMatchRecord(row, userId)),
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to update item", error);
  }
};

// DELETE /api/items/:id — own items only
export const handleDeleteItem: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const row = await findItemById(routeParam(req.params.id));
    if (!row) {
      return res.status(404).json({ error: "Item not found" });
    }
    if (row.reported_by !== userId) {
      return res
        .status(403)
        .json({ error: "You can only delete your own reports" });
    }

    // Matches referencing this item are removed by ON DELETE CASCADE.
    await deleteItemOwnedBy(row.id, userId);
    return res.status(200).json({ ok: true });
  } catch (error) {
    return sendServerError(res, "Failed to delete item", error);
  }
};

// GET /api/items/:id/photo — the image bytes, cacheable (the URL carries a version)
export const handleGetItemPhoto: RequestHandler = async (req, res) => {
  try {
    const photo = await getItemPhoto(routeParam(req.params.id));
    if (!photo) {
      return res.status(404).json({ error: "No photo for this report" });
    }

    res.setHeader("Content-Type", photo.mime_type);
    res.setHeader("Cache-Control", "public, max-age=604800, immutable");
    // Never let a browser reinterpret the bytes as something other than the
    // declared image type.
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    return res.status(200).send(photo.data);
  } catch (error) {
    return sendServerError(res, "Failed to load photo", error);
  }
};
