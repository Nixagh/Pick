import {
  isValidPvpId,
  decodeRoundStatsUnitId,
  roundStatsQualityIndex,
  ROUND_STATS_MONEY_PAY_LABELS,
  ROUND_STATS_MONEY_SOURCE_LABELS,
  type RoundStatsBoardUnit,
  type RoundStatsDictResponse,
  type RoundStatsPlayer,
  type RoundStatsRound,
  type RoundStatsRoundPlayerView,
  type RoundStatsRoundResponse,
  type RoundStatsSummaryResponse,
  type RoundStatsTimelineResponse,
  type RoundStatsUnitCount,
} from '@banpick/shared';
import { getAdminToken } from './adminApi';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

export { isValidPvpId, decodeRoundStatsUnitId };
export type {
  RoundStatsBoardUnit,
  RoundStatsDictResponse,
  RoundStatsPlayer,
  RoundStatsRound,
  RoundStatsRoundPlayerView,
  RoundStatsRoundResponse,
  RoundStatsSummaryResponse,
  RoundStatsTimelineResponse,
  RoundStatsUnitCount,
};

const readError = async (res: Response, fallback: string): Promise<string> => {
  try {
    const data = await res.json();
    if (data?.error) return String(data.error);
  } catch {
    // ignore
  }
  return fallback;
};

const getJson = async <T>(path: string, fallback: string): Promise<T> => {
  const res = await fetch(`${serverUrl}${path}`);
  if (!res.ok) throw new Error(await readError(res, fallback));
  return (await res.json()) as T;
};

export interface RoundStatsRoomRound {
  round: number;
  pvpId: string;
  /** true = dữ liệu round đã nằm trong DB, mở ra là có ngay; false = sẽ tải từ game khi bấm. */
  stored: boolean;
}

export interface RoundStatsRoomEntry {
  code: string;
  finishedAt: number | string | null;
  hostDisplayName: string | null;
  teamNames: string[];
  rounds: RoundStatsRoomRound[];
}

export interface RoundStatsRoomsResponse {
  rooms: RoundStatsRoomEntry[];
  total: number;
  page: number;
  totalPages: number;
  seasonAll: boolean;
}

export const fetchRoundStatsRooms = (params: {
  page: number;
  limit: number;
  q?: string;
  season?: string;
}): Promise<RoundStatsRoomsResponse> => {
  const query = new URLSearchParams({ page: String(params.page), limit: String(params.limit) });
  if (params.q?.trim()) query.set('q', params.q.trim());
  if (params.season) query.set('season', params.season);
  return getJson<RoundStatsRoomsResponse>(
    `/api/round-stats/rooms?${query.toString()}`,
    'Không tải được danh sách trận có pvpId',
  );
};

export const fetchRoundStatsSummary = (pvpId: string): Promise<RoundStatsSummaryResponse> =>
  getJson<RoundStatsSummaryResponse>(
    `/api/round-stats/${encodeURIComponent(pvpId)}`,
    'Không tải được thống kê trận',
  );

export const fetchRoundStatsRound = (pvpId: string, round: number): Promise<RoundStatsRoundResponse> =>
  getJson<RoundStatsRoundResponse>(
    `/api/round-stats/${encodeURIComponent(pvpId)}/rounds/${round}`,
    'Không tải được round này',
  );

export const fetchRoundStatsTimeline = (pvpId: string, gameId: string): Promise<RoundStatsTimelineResponse> =>
  getJson<RoundStatsTimelineResponse>(
    `/api/round-stats/${encodeURIComponent(pvpId)}/players/${encodeURIComponent(gameId)}`,
    'Không tải được lịch sử của người chơi',
  );

export const fetchRoundStatsDict = (pvpId: string): Promise<RoundStatsDictResponse> =>
  getJson<RoundStatsDictResponse>(
    `/api/round-stats/${encodeURIComponent(pvpId)}/dict`,
    'Không tải được từ điển tên/icon',
  );

/** Ép tải lại từ upstream (chỉ admin); dùng nút Làm mới khi cần đối chiếu dữ liệu mới. */
export const refreshRoundStats = async (pvpId: string): Promise<RoundStatsSummaryResponse> => {
  const token = getAdminToken();
  const res = await fetch(`${serverUrl}/api/round-stats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
    body: JSON.stringify({ pvpId, refresh: true }),
  });
  if (!res.ok) throw new Error(await readError(res, 'Không tải lại được dữ liệu trận'));
  return (await res.json()) as RoundStatsSummaryResponse;
};

/** Menu "Làm mới" khi chưa phải admin sẽ nhận 403 rõ ràng; view hiển thị toast. */
export const canForceRefresh = (): boolean => Boolean(getAdminToken());

export const roundStatsAssetUrl = (name?: string | null, kind: 'zzq' | 'headicon' = 'zzq'): string | null => {
  if (!name) return null;
  return `${serverUrl}/media/round-stats/img/${kind}/${name}`;
};

export const roundStatsHeadUrl = (name?: string | null): string | null =>
  roundStatsAssetUrl(name, 'headicon');

export const QUALITY_LABELS = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];

export interface QualityTone {
  border: string;
  bg: string;
  text: string;
  pip: string;
  label: string;
}

/** Màu theo độ hiếm (đã chuẩn hoá về chỉ số 1..5; catalog gốc dùng chuỗi). */
export const QUALITY_TONES: Record<number, QualityTone> = {
  1: { border: 'border-slate-500/60', bg: 'bg-slate-800/70', text: 'text-slate-300', pip: 'bg-slate-400', label: 'Common' },
  2: { border: 'border-emerald-500/60', bg: 'bg-emerald-950/50', text: 'text-emerald-300', pip: 'bg-emerald-400', label: 'Uncommon' },
  3: { border: 'border-sky-500/60', bg: 'bg-sky-950/50', text: 'text-sky-300', pip: 'bg-sky-400', label: 'Rare' },
  4: { border: 'border-violet-500/60', bg: 'bg-violet-950/50', text: 'text-violet-300', pip: 'bg-violet-400', label: 'Epic' },
  5: { border: 'border-amber-400/70', bg: 'bg-amber-950/50', text: 'text-amber-300', pip: 'bg-amber-400', label: 'Legendary' },
};

export const qualityTone = (quality: unknown): QualityTone => QUALITY_TONES[roundStatsQualityIndex(quality)] || QUALITY_TONES[1];

export const formatInt = (value: number): string =>
  Number(value || 0).toLocaleString('vi-VN');

export const formatDamage = (value: number): string => {
  const numeric = Number(value || 0);
  if (Math.abs(numeric) >= 1000) return `${(numeric / 1000).toFixed(1)}k`;
  return numeric.toFixed(1);
};

export const formatDuration = (ms: number): string => {
  const seconds = Number(ms || 0) / 1000;
  if (!seconds) return '—';
  return `${seconds.toFixed(1)}s`;
};

export const dpsOf = (dealt: number, durationMs: number): number => {
  if (!durationMs || durationMs <= 0) return 0;
  return Math.round((Number(dealt || 0) / (durationMs / 60000)) * 10) / 10;
};

export const moneySourceLabel = (key: number): string =>
  ROUND_STATS_MONEY_SOURCE_LABELS[key] || `Nguồn #${key}`;

export const moneyPayLabel = (key: number): string =>
  ROUND_STATS_MONEY_PAY_LABELS[key] || `Khoản #${key}`;

export const roundResultLabel = (result: string): string =>
  result === 'W' ? 'Thắng' : result === 'L' ? 'Thua' : 'Hòa';

export const roundResultClass = (result: string): string =>
  result === 'W'
    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
    : result === 'L'
      ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
      : 'border-amber-500/40 bg-amber-500/10 text-amber-300';

export interface RoundStatsToggles {
  dmg: boolean;
  econ: boolean;
  board: boolean;
  equip: boolean;
  syn: boolean;
  time: boolean;
}

export const DEFAULT_ROUND_STATS_TOGGLES: RoundStatsToggles = {
  dmg: true,
  econ: true,
  board: true,
  equip: true,
  syn: true,
  time: false,
};

export const ROUND_STATS_TOGGLE_ITEMS: Array<{ key: keyof RoundStatsToggles; label: string }> = [
  { key: 'dmg', label: 'Sát thương / DPS' },
  { key: 'econ', label: 'Kinh tế' },
  { key: 'board', label: 'Đội hình' },
  { key: 'equip', label: 'Trang bị' },
  { key: 'syn', label: 'Tộc-hệ' },
  { key: 'time', label: 'Thời gian' },
];
