import { RequestHandler } from "express";
import type { UserRole } from "../../shared/api";
import { verifyAuthToken } from "../auth/jwt";
import { findUserById } from "../db/users-repo";
import { sendServerError } from "../lib/http";

declare global {
  namespace Express {
    interface Request {
      authUser?: {
        userId: string;
        email: string;
        role: UserRole;
      };
    }
  }
}

function readBearerToken(header: string | undefined): string | null {
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}

export const SUSPENDED_MESSAGE =
  "Your account has been suspended. Please contact the Lost & Found office.";

type Resolved =
  | { ok: true; user: NonNullable<Express.Request["authUser"]> }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Verifies the token, then loads the account it names.
 *
 * The database lookup is what makes suspension, deletion and role changes take
 * effect immediately — a still-valid 7-day token is not enough on its own.
 */
async function resolveUser(token: string): Promise<Resolved> {
  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch (_error) {
    return { ok: false, status: 401, error: "Invalid or expired token" };
  }

  const row = await findUserById(payload.userId);
  if (!row) {
    return {
      ok: false,
      status: 401,
      error: "This account no longer exists. Please sign in again.",
    };
  }
  if (row.status === "suspended") {
    return { ok: false, status: 403, error: SUSPENDED_MESSAGE };
  }

  return {
    ok: true,
    user: { userId: row.id, email: row.email, role: row.role },
  };
}

/** Rejects the request unless a valid token for an active account is present. */
export const requireAuth: RequestHandler = async (req, res, next) => {
  const token = readBearerToken(req.headers.authorization);
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const result = await resolveUser(token);
    if (result.ok === false) {
      return res.status(result.status).json({ error: result.error });
    }
    req.authUser = result.user;
    return next();
  } catch (error) {
    return sendServerError(res, "Could not verify your session", error);
  }
};

/** requireAuth, plus the account must have the admin role. */
export const requireAdmin: RequestHandler = (req, res, next) => {
  return requireAuth(req, res, (error?: unknown) => {
    if (error) return next(error);
    if (req.authUser?.role !== "admin") {
      return res.status(403).json({ error: "Admin access required" });
    }
    return next();
  });
};

/**
 * Attaches the user when a valid token is present but always continues.
 *
 * Used by the public item feed: guests can browse reports, while signed-in
 * students additionally receive the contact details on each report. An
 * expired token or a suspended account is treated the same as no token.
 */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = readBearerToken(req.headers.authorization);

  if (token) {
    try {
      const result = await resolveUser(token);
      if (result.ok) req.authUser = result.user;
    } catch (_error) {
      // A database hiccup here only costs the guest view, not the request.
    }
  }

  return next();
};
