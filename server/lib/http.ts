import type { Response } from "express";
import { DatabaseConfigError } from "../db/postgres";

/** Request-parsing helpers shared by the route handlers. */

/**
 * Express 5 types route params as `string | string[]`, since a pattern can bind
 * the same name more than once. Our routes never do, so collapse to a string.
 */
export function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

/** Reads a query parameter as a trimmed string, ignoring array/empty forms. */
export function queryParam(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** Reads ?page= and ?pageSize= with sane bounds; returns LIMIT/OFFSET too. */
export function pagination(
  query: Record<string, unknown>,
  defaultSize = 20,
): { page: number; pageSize: number; limit: number; offset: number } {
  const page = Math.max(
    Math.floor(Number(queryParam(query.page) ?? "1")) || 1,
    1,
  );
  const size =
    Math.floor(Number(queryParam(query.pageSize) ?? String(defaultSize))) ||
    defaultSize;
  const pageSize = Math.min(Math.max(size, 1), 100);
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

/**
 * Sends a 500 (or 503 when the database is not configured / reachable).
 *
 * The real error is logged on the server. In production the browser only gets
 * the generic context message — raw database errors can reveal table names,
 * constraint names and query fragments.
 */
export function sendServerError(
  res: Response,
  context: string,
  error: unknown,
) {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`${context}:`, detail);

  if (error instanceof DatabaseConfigError) {
    return res.status(503).json({ error: detail });
  }
  const code = (error as { code?: string } | null)?.code;
  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "57P03") {
    return res
      .status(503)
      .json({
        error:
          "The database is not reachable right now. Please try again shortly.",
      });
  }

  const showDetail = process.env.NODE_ENV !== "production";
  return res
    .status(500)
    .json({ error: showDetail ? `${context}: ${detail}` : context });
}
