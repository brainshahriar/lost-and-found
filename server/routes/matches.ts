import { RequestHandler } from "express";
import {
  MatchResponse,
  MatchesResponse,
  RunMatchesResponse,
  UpdateMatchRequest,
} from "../../shared/api";
import { findItemById } from "../db/items-repo";
import { routeParam, sendServerError } from "../lib/http";
import {
  findMatchById,
  listMatchesForItem,
  listMatchesForUser,
  toMatchRecord,
} from "../db/matches-repo";
import { decideMatchAsOwner, runMatchesForItem } from "../lib/match-service";

// POST /api/matches/run — re-run the matcher for one of your own items
export const handleRunMatches: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const { itemId } = (req.body ?? {}) as { itemId?: string };

    if (!itemId) {
      return res.status(400).json({ error: "itemId is required" });
    }

    const item = await findItemById(itemId);
    if (!item) {
      return res.status(404).json({ error: "Item not found" });
    }
    if (item.reported_by !== userId) {
      return res
        .status(403)
        .json({ error: "You can only run matching on your own reports" });
    }

    const created = await runMatchesForItem(itemId);
    const response: RunMatchesResponse = {
      matches: created.map((row) => toMatchRecord(row, userId)),
      message: created.length
        ? `Found ${created.length} new potential match${created.length === 1 ? "" : "es"}`
        : "No new matches found yet — we'll keep checking as new items are reported",
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Matching failed", error);
  }
};

// GET /api/matches — every match touching one of the user's items
export const handleGetMatches: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const rows = await listMatchesForUser(userId);

    const response: MatchesResponse = {
      matches: rows.map((row) => toMatchRecord(row, userId)),
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to load matches", error);
  }
};

// GET /api/matches/item/:id — matches for a single item you reported
export const handleGetItemMatches: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const item = await findItemById(routeParam(req.params.id));
    if (!item) {
      return res.status(404).json({ error: "Item not found" });
    }
    if (item.reported_by !== userId) {
      return res
        .status(403)
        .json({ error: "You can only view matches for your own reports" });
    }

    const response: MatchesResponse = {
      matches: (await listMatchesForItem(item.id)).map((row) =>
        toMatchRecord(row, userId),
      ),
    };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to load matches", error);
  }
};

// PUT /api/matches/:id — confirm or reject a match
export const handleUpdateMatch: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser!.userId;
    const { status } = (req.body ?? {}) as UpdateMatchRequest;

    if (status !== "confirmed" && status !== "rejected") {
      return res
        .status(400)
        .json({ error: "status must be 'confirmed' or 'rejected'" });
    }

    // Ownership, the pending check and — on confirm — resolving both reports
    // all happen in one locked transaction (see match-service.ts).
    const result = await decideMatchAsOwner(
      routeParam(req.params.id),
      userId,
      status,
    );
    if (result.ok === false) {
      return res.status(result.httpStatus).json({ error: result.error });
    }

    const updated = (await findMatchById(result.matchId))!;
    const response: MatchResponse = { match: toMatchRecord(updated, userId) };
    return res.status(200).json(response);
  } catch (error) {
    return sendServerError(res, "Failed to update match", error);
  }
};
