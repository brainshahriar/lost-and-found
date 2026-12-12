import type { ApiError } from "@shared/api";

/**
 * Thin wrapper around fetch for the portal's JSON API.
 *
 * Always resolves — network failures and error responses both come back as
 * `{ ok: false, error }` so callers never need a try/catch.
 */
export interface ApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null;
}

export async function apiRequest<T>(
  path: string,
  { method = "GET", body, token }: RequestOptions = {},
): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const payload = (await response.json().catch(() => null)) as
      | (T & ApiError)
      | null;

    if (!response.ok) {
      return {
        ok: false,
        error: payload?.error ?? `Request failed (${response.status})`,
      };
    }

    return { ok: true, data: (payload ?? undefined) as T };
  } catch (_error) {
    return { ok: false, error: "Could not reach the server. Is it running?" };
  }
}

/** Builds a query string from a params object, skipping empty values. */
export function toQueryString(
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
