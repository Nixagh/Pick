import type { SeasonInfo } from '@banpick/shared';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { CACHE_TTL, queryKeys } from './queryKeys';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

export type { SeasonInfo } from '@banpick/shared';

export interface SeasonListResponse {
  seasons: SeasonInfo[];
  activeKey: string;
  current: SeasonInfo;
}

/** Lựa chọn mùa trên giao diện: 'current' = mùa đang mở, 'all' = toàn thời gian, còn lại là key mùa. */
export type SeasonSelection = 'current' | 'all' | string;

export const fetchSeasons = async (): Promise<SeasonListResponse> => {
  const res = await fetch(`${serverUrl}/api/seasons`);
  if (!res.ok) throw new Error('Không thể tải danh sách mùa');
  const data = await res.json();
  return {
    seasons: Array.isArray(data?.seasons) ? data.seasons : [],
    activeKey: typeof data?.activeKey === 'string' ? data.activeKey : '',
    current: data?.current || { key: '', name: 'Mùa hiện tại', startedAt: 0, auto: true },
  };
};

export const useSeasons = () => {
  const query = useCachedQuery<SeasonListResponse>({
    key: queryKeys.seasons(),
    ttlMs: CACHE_TTL.seasons,
    revalidateOnFocus: true,
    focusMinAgeMs: 60_000,
    fetcher: fetchSeasons,
  });
  return {
    seasons: query.data?.seasons || [],
    activeKey: query.data?.activeKey || '',
    current: query.data?.current || null,
    loading: query.loading,
  };
};

/** Chuỗi `season` gửi lên API; 'current' và 'all' giữ nguyên. */
export const seasonQueryValue = (selection: SeasonSelection): string =>
  !selection || selection === 'current' ? 'current' : selection;

export const formatSeasonDate = (ts?: number): string =>
  ts ? new Date(ts).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
