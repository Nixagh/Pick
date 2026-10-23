import { useState, useEffect, useCallback } from 'react';
import { Clan } from '@banpick/shared';

const SERVER_URL = import.meta.env.VITE_BACKEND_URL || '';

/** Cache to avoid repeated fetches within the same page session */
let cachedClans: Clan[] | null = null;
let cachePromise: Promise<Clan[]> | null = null;

async function fetchClansFromServer(): Promise<Clan[]> {
  if (cachedClans) return cachedClans;
  if (cachePromise) return cachePromise;

  cachePromise = fetch(`${SERVER_URL}/api/clans`)
    .then((r) => {
      if (!r.ok) throw new Error('Không thể tải danh sách Tộc/Hệ');
      return r.json();
    })
    .then((data) => {
      const clans: Clan[] = data.clans || [];
      cachedClans = clans;
      cachePromise = null;
      return clans;
    })
    .catch((err) => {
      console.warn('[useClans] Failed to fetch clans:', err);
      cachePromise = null;
      throw err;
    });

  return cachePromise;
}

/** Invalidate cache (call after admin CRUD operations) */
export function invalidateClansCache() {
  cachedClans = null;
  cachePromise = null;
}

export function useClans() {
  const [clans, setClans] = useState<Clan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchClansFromServer();
      setClans(result);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { clans, loading, error, reload: load };
}
