import { useCallback, useEffect, useRef, useState } from 'react';
import { queryCache } from '@banpick/shared';

export interface UseCachedQueryOptions<T> {
  key: string;
  fetcher: () => Promise<T>;
  ttlMs: number;
  enabled?: boolean;
  revalidateOnFocus?: boolean;
  focusMinAgeMs?: number;
}

export interface UseCachedQueryResult<T> {
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string;
  refresh: (force?: boolean) => Promise<void>;
}

/**
 * Cache-first cho màn danh sách: hiển thị cache ngay, chỉ fetch khi hết TTL
 * hoặc khi bị force (nút Làm mới / revalidate khi focus).
 */
export const useCachedQuery = <T>({
  key,
  fetcher,
  ttlMs,
  enabled = true,
  revalidateOnFocus = true,
  focusMinAgeMs = 60_000,
}: UseCachedQueryOptions<T>): UseCachedQueryResult<T> => {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const keyRef = useRef(key);
  keyRef.current = key;
  const requestRef = useRef(0);
  const updatedAtRef = useRef(0);

  const run = useCallback(
    async (force: boolean) => {
      if (!enabled) return;

      const currentKey = key;
      const requestId = ++requestRef.current;
      const cached = queryCache.get<T>(currentKey);

      if (cached) {
        setData(cached.data);
        updatedAtRef.current = cached.updatedAt;
        setLoading(false);
        setError('');
        if (!force && queryCache.isFresh(currentKey, ttlMs)) {
          setRefreshing(false);
          return;
        }
        setRefreshing(true);
      } else {
        setLoading(true);
        setRefreshing(false);
        setError('');
      }

      try {
        const entry = await queryCache.fetch(currentKey, fetcherRef.current);
        if (requestId !== requestRef.current || keyRef.current !== currentKey) return;
        setData(entry.data);
        updatedAtRef.current = entry.updatedAt;
        setError('');
      } catch (err: any) {
        if (requestId !== requestRef.current || keyRef.current !== currentKey) return;
        setError(err?.message || 'Không tải được dữ liệu');
      } finally {
        if (requestId === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [enabled, key, ttlMs],
  );

  useEffect(() => {
    requestRef.current += 1;
    const cached = queryCache.get<T>(key);
    setData(cached?.data ?? null);
    updatedAtRef.current = cached?.updatedAt ?? 0;
    setError('');
    setLoading(!cached && enabled);
    setRefreshing(false);

    if (enabled) void run(false);

    return () => {
      requestRef.current += 1;
    };
  }, [enabled, key, run]);

  useEffect(() => {
    if (!enabled) return;
    const unsubscribe = queryCache.subscribe((prefix) => {
      if (prefix && !key.startsWith(prefix)) return;
      void run(true);
    });
    return unsubscribe;
  }, [enabled, key, run]);

  useEffect(() => {
    if (!enabled || !revalidateOnFocus) return;

    const revalidate = () => {
      if (!updatedAtRef.current) return;
      if (Date.now() - updatedAtRef.current < focusMinAgeMs) return;
      if (!queryCache.get(key)) return;
      void run(true);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') revalidate();
    };

    window.addEventListener('focus', revalidate);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', revalidate);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, focusMinAgeMs, key, revalidateOnFocus, run]);

  const refresh = useCallback(
    async (force = true) => {
      await run(force);
    },
    [run],
  );

  return { data, loading, refreshing, error, refresh };
};
