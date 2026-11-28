import { useState, useEffect, useCallback } from 'react';
import type {
  ActivityHistoryItem,
  ActivityHistoryResponse,
  HistoryFilterType,
} from '@flagora/core';
import { fetchActivityHistory } from '../services/apiClient.js';

export function useActivityHistory(sessionToken: string | null, filter: HistoryFilterType = 'all') {
  const [items, setItems] = useState<ActivityHistoryItem[]>([]);
  const [summary, setSummary] = useState<{
    currentPins: number;
    totalEarnedPins: number;
    totalSpentPins: number;
  }>({
    currentPins: 0,
    totalEarnedPins: 0,
    totalSpentPins: 0,
  });
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (!sessionToken) return;
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const res: ActivityHistoryResponse = await fetchActivityHistory(sessionToken, {
          filter,
          page: targetPage,
          limit: 20,
        });
        setSummary({
          currentPins: res.currentPins,
          totalEarnedPins: res.totalEarnedPins,
          totalSpentPins: res.totalSpentPins,
        });
        setPage(res.page);
        setHasMore(res.hasMore);
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load history');
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [sessionToken, filter],
  );

  useEffect(() => {
    void loadPage(1, false);
  }, [loadPage]);

  const loadMore = () => {
    if (!hasMore || isLoadingMore) return;
    void loadPage(page + 1, true);
  };

  const refetch = () => {
    void loadPage(1, false);
  };

  return {
    items,
    summary,
    hasMore,
    isLoading,
    isLoadingMore,
    error,
    loadMore,
    refetch,
  };
}
