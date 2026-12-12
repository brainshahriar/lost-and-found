import type { Request, RequestHandler } from "express";

/**
 * A small in-memory, fixed-window rate limiter for the sign-in endpoints.
 *
 * Two limits apply to each request:
 *   - per account (IP + submitted email): stops password guessing against one
 *     student, even from a shared campus network;
 *   - per IP address: a generous ceiling, because a whole campus can sit behind
 *     one NAT address and must not lock itself out.
 *
 * In-memory is enough for one server instance (a free hosting plan). Several
 * instances would each keep their own counts — still a limit, just a looser one.
 */

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();

// Forget expired windows now and then so the map cannot grow without bound.
let lastSweep = Date.now();
function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}

function hit(
  key: string,
  limit: number,
  windowMs: number,
  now: number,
): number | null {
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  current.count++;
  return current.count > limit
    ? Math.ceil((current.resetAt - now) / 1000)
    : null;
}

export function rateLimit(options: {
  name: string;
  windowMs: number;
  perAccount?: number;
  perIp: number;
}): RequestHandler {
  return (req: Request, res, next) => {
    if (process.env.RATE_LIMIT === "off") return next();

    const now = Date.now();
    sweep(now);

    const ip = req.ip ?? "unknown";
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    const blockedFor =
      (options.perAccount && email
        ? hit(
            `${options.name}:acct:${ip}:${email}`,
            options.perAccount,
            options.windowMs,
            now,
          )
        : null) ??
      hit(`${options.name}:ip:${ip}`, options.perIp, options.windowMs, now);

    if (blockedFor !== null) {
      res.setHeader("Retry-After", String(blockedFor));
      const minutes = Math.max(1, Math.ceil(blockedFor / 60));
      return res.status(429).json({
        error: `Too many attempts. Please wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`,
      });
    }
    return next();
  };
}

/** For tests. */
export function resetRateLimits(): void {
  windows.clear();
}
