import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, type ApiResult } from "@/lib/api";

/**
 * Data hooks for the admin dashboard. Every request carries the signed-in
 * admin's token; the server re-checks the admin role on each one.
 */

export interface AdminQuery<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** GETs `path` whenever it changes; `reload()` fetches it again. */
export function useAdminQuery<T>(path: string): AdminQuery<T> {
  const { token } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);

    apiRequest<T>(path, { token }).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setData(result.data ?? null);
        setError(null);
      } else {
        setError(result.error ?? "Request failed");
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [path, token, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, loading, reload };
}

/** Returns a function that sends a change (PATCH / POST / DELETE) as the admin. */
export function useAdminMutation() {
  const { token } = useAuth();
  return useCallback(
    <T = unknown>(
      path: string,
      method: "POST" | "PATCH" | "DELETE",
      body?: unknown,
    ): Promise<ApiResult<T>> => apiRequest<T>(path, { method, body, token }),
    [token],
  );
}

/** Downloads an authenticated file (the CSV export) through a temporary link. */
export async function downloadWithToken(
  path: string,
  filename: string,
  token: string | null,
): Promise<string | null> {
  try {
    const response = await fetch(path, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) return `Download failed (${response.status})`;

    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return null;
  } catch {
    return "Could not reach the server";
  }
}

/** Builds "?a=1&b=2" from filters, skipping empty values. */
export function adminQueryString(
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== "all")
      search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}
