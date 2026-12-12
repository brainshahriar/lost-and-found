import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from "react";
import type {
  CreateItemRequest,
  CreateItemResponse,
  ItemRecord,
  ItemSearchParams,
  ItemStats,
  ItemsResponse,
  MatchRecord,
  MatchResponse,
  MatchesResponse,
  RunMatchesResponse,
  UpdateItemRequest,
  UpdateItemResponse,
} from "@shared/api";
import { apiRequest, toQueryString } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

/**
 * All Lost & Found data comes from the PostgreSQL-backed API, so every student
 * sees the same reports. Nothing is stored in the browser except the auth token.
 */

const EMPTY_STATS: ItemStats = { total: 0, lost: 0, found: 0, resolved: 0 };

export interface ItemsContextType {
  /** Public feed for the current filters. */
  items: ItemRecord[];
  total: number;
  stats: ItemStats;
  /** Reports created by the signed-in student. */
  myItems: ItemRecord[];
  /** Matches touching any of the signed-in student's reports. */
  matches: MatchRecord[];
  loadingItems: boolean;
  /** True while the next feed page is being appended. */
  loadingMore: boolean;
  loadingMine: boolean;
  error: string | null;
  loadItems: (params?: ItemSearchParams) => Promise<void>;
  /** Appends the next page of the feed, with the same filters. */
  loadMore: () => Promise<void>;
  refreshMine: () => Promise<void>;
  createItem: (
    input: CreateItemRequest,
  ) => Promise<{ ok: boolean; error?: string; matches?: MatchRecord[] }>;
  deleteItem: (id: string) => Promise<{ ok: boolean; error?: string }>;
  /** Edits one of the signed-in student’s own reports and re-runs the matcher. */
  updateItem: (
    id: string,
    input: UpdateItemRequest,
  ) => Promise<{ ok: boolean; error?: string; matches?: MatchRecord[] }>;
  runMatching: (
    itemId: string,
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  respondToMatch: (
    id: string,
    status: "confirmed" | "rejected",
  ) => Promise<{ ok: boolean; error?: string }>;
}

const ItemsContext = createContext<ItemsContextType | undefined>(undefined);

export const ItemsProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { token, isAuthenticated } = useAuth();

  const [items, setItems] = useState<ItemRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<ItemStats>(EMPTY_STATS);
  const [myItems, setMyItems] = useState<ItemRecord[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  // The filters and page of the feed currently on screen, for "load more".
  const feed = useRef<{ params: ItemSearchParams; page: number }>({
    params: {},
    page: 1,
  });
  const [loadingMine, setLoadingMine] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    const result = await apiRequest<ItemStats>("/api/items/stats");
    if (result.ok && result.data) setStats(result.data);
  }, []);

  const feedQuery = (params: ItemSearchParams, page: number) =>
    toQueryString({
      q: params.q,
      type: params.type,
      category: params.category,
      status: params.status,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      page,
      limit: params.limit,
    });

  const loadItems = useCallback(
    async (params: ItemSearchParams = {}) => {
      setLoadingItems(true);
      setError(null);
      feed.current = { params, page: params.page ?? 1 };

      const query = toQueryString({
        q: params.q,
        type: params.type,
        category: params.category,
        status: params.status,
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
        page: params.page,
        limit: params.limit,
      });

      const result = await apiRequest<ItemsResponse>(`/api/items${query}`, {
        token,
      });

      if (result.ok && result.data) {
        setItems(result.data.items);
        setTotal(result.data.total);
      } else {
        setError(result.error ?? "Could not load items");
        setItems([]);
        setTotal(0);
      }

      setLoadingItems(false);
      void loadStats();
    },
    [token, loadStats],
  );

  const loadMore = useCallback(async () => {
    const next = feed.current.page + 1;
    setLoadingMore(true);
    const result = await apiRequest<ItemsResponse>(
      `/api/items${feedQuery(feed.current.params, next)}`,
      { token },
    );
    if (result.ok && result.data) {
      feed.current.page = next;
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [
          ...current,
          ...result.data!.items.filter((item) => !seen.has(item.id)),
        ];
      });
      setTotal(result.data.total);
    }
    setLoadingMore(false);
  }, [token]);

  const refreshMine = useCallback(async () => {
    if (!token) {
      setMyItems([]);
      setMatches([]);
      return;
    }

    setLoadingMine(true);

    const [mine, matched] = await Promise.all([
      apiRequest<ItemsResponse>("/api/items/my", { token }),
      apiRequest<MatchesResponse>("/api/matches", { token }),
    ]);

    if (mine.ok && mine.data) setMyItems(mine.data.items);
    if (matched.ok && matched.data) setMatches(matched.data.matches);

    setLoadingMine(false);
  }, [token]);

  // Counts are shown on several pages, so they load once up front. The feed
  // itself is driven by whichever page owns the search filters.
  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    void refreshMine();
  }, [refreshMine, isAuthenticated]);

  const createItem = useCallback<ItemsContextType["createItem"]>(
    async (input) => {
      const result = await apiRequest<CreateItemResponse>("/api/items", {
        method: "POST",
        body: input,
        token,
      });

      if (!result.ok || !result.data) {
        return {
          ok: false,
          error: result.error ?? "Could not submit your report",
        };
      }

      await Promise.all([loadItems(), refreshMine()]);
      return { ok: true, matches: result.data.matches };
    },
    [token, loadItems, refreshMine],
  );

  const deleteItem = useCallback<ItemsContextType["deleteItem"]>(
    async (id) => {
      const result = await apiRequest(`/api/items/${id}`, {
        method: "DELETE",
        token,
      });
      if (!result.ok) return { ok: false, error: result.error };

      await Promise.all([loadItems(), refreshMine()]);
      return { ok: true };
    },
    [token, loadItems, refreshMine],
  );

  const updateItem = useCallback<ItemsContextType["updateItem"]>(
    async (id, input) => {
      const result = await apiRequest<UpdateItemResponse>(`/api/items/${id}`, {
        method: "PUT",
        body: input,
        token,
      });

      if (!result.ok || !result.data) {
        return {
          ok: false,
          error: result.error ?? "Could not save your changes",
        };
      }

      await Promise.all([loadItems(), refreshMine()]);
      return { ok: true, matches: result.data.matches };
    },
    [token, loadItems, refreshMine],
  );
  const runMatching = useCallback<ItemsContextType["runMatching"]>(
    async (itemId) => {
      const result = await apiRequest<RunMatchesResponse>("/api/matches/run", {
        method: "POST",
        body: { itemId },
        token,
      });

      if (!result.ok || !result.data) {
        return { ok: false, error: result.error ?? "Matching failed" };
      }

      await refreshMine();
      return { ok: true, message: result.data.message };
    },
    [token, refreshMine],
  );

  const respondToMatch = useCallback<ItemsContextType["respondToMatch"]>(
    async (id, status) => {
      const result = await apiRequest<MatchResponse>(`/api/matches/${id}`, {
        method: "PUT",
        body: { status },
        token,
      });

      if (!result.ok) return { ok: false, error: result.error };

      // Confirming resolves both items, so the public feed changes too.
      await Promise.all([loadItems(), refreshMine()]);
      return { ok: true };
    },
    [token, loadItems, refreshMine],
  );

  const value = useMemo<ItemsContextType>(
    () => ({
      items,
      total,
      stats,
      myItems,
      matches,
      loadingItems,
      loadingMore,
      loadingMine,
      error,
      loadItems,
      loadMore,
      refreshMine,
      createItem,
      deleteItem,
      updateItem,
      runMatching,
      respondToMatch,
    }),
    [
      items,
      total,
      stats,
      myItems,
      matches,
      loadingItems,
      loadingMore,
      loadingMine,
      error,
      loadItems,
      loadMore,
      refreshMine,
      createItem,
      deleteItem,
      updateItem,
      runMatching,
      respondToMatch,
    ],
  );

  return (
    <ItemsContext.Provider value={value}>{children}</ItemsContext.Provider>
  );
};

export const useItems = (): ItemsContextType => {
  const context = useContext(ItemsContext);
  if (!context) {
    throw new Error("useItems must be used within ItemsProvider");
  }
  return context;
};
