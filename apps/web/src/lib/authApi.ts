import { queryCache } from '@banpick/shared';
import type { BadgeView, PlayerCosmetics, SeasonInfo } from '@banpick/shared';
import { CACHE_TTL, queryKeys } from './queryKeys';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

export interface AuthUser {
  id: string;
  username?: string;
  displayName: string;
  role: string;
  score: number;
  avatarUrl?: string;
  gameId?: string;
  gachaTokens: number;
  cosmetics?: PlayerCosmetics;
}

export interface RecentMatchRecord {
  matchKey: string;
  roomCode?: string;
  rounds: number;
  points: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
  manual?: boolean;
}

export interface AccountStats {
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  /** Series đã chốt toàn hệ thống mà người này không tham gia. */
  skipped: number;
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
  recentMatches: RecentMatchRecord[];
}

export interface AccountProfileStats {
  totalMatches: number;
  totalSeries: number;
  played: number;
  skipped: number;
  draws: number;
  winRate: number;
  podiumRate: number;
  top3Count: number;
  avgPlacement: number;
  bestPlacement: number;
  worstPlacement: number;
  placementCounts: Record<string, number>;
  currentWinStreak: number;
  longestWinStreak: number;
  form: Array<{
    matchKey: string;
    roomCode?: string;
    placement: number;
    result: 'WIN' | 'LOSS' | 'DRAW' | null;
    lockedAt: number;
  }>;
}

export interface AccountRivalSummary {
  opponentId: string;
  displayName: string;
  avatarUrl?: string;
  matches: number;
  together: number;
  against: number;
  wins: number;
  losses: number;
  draws: number;
  /** Trận đối đầu mà cả hai đội đều không về nhất, nằm trong both wins và losses của hai phía. */
  bothLost: number;
  avgPlacement: number;
  lastMetAt: number;
  /** true khi chưa từng chung series đã chốt — các số liệu đều 0. */
  neverMet?: boolean;
}

export interface RivalBoardPage {
  items: AccountRivalSummary[];
  total: number;
  metTotal: number;
  unmetTotal: number;
  page: number;
  pageSize: number;
}

export interface ProfileFormRow {
  matchKey: string;
  roomCode?: string;
  placement: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
  totalPoints: number;
  format?: 'SOLO' | 'DUO' | 'SQUAD';
  teamCount?: number;
}

export interface ProfileFormPage {
  items: ProfileFormRow[];
  total: number;
  page: number;
  pageSize: number;
  totalSeries: number;
}

export interface AccountStatsView {
  userId: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  season?: SeasonInfo | null;
  seasonAll?: boolean;
  stats: AccountStats;
  profile?: AccountProfileStats;
  rivals?: AccountRivalSummary[];
  totalSeries?: number;
  badges: BadgeView[];
}

export const authFetch = (path: string, init: RequestInit = {}): Promise<Response> => {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${serverUrl}${path}`, { ...init, credentials: 'include', headers });
};

export const readApiError = async (res: Response, fallback: string): Promise<string> => {
  try {
    const data = await res.json();
    return data?.error || fallback;
  } catch {
    return fallback;
  }
};

const parseJson = async <T>(res: Response, fallback: string): Promise<T> => {
  if (!res.ok) throw new Error(await readApiError(res, fallback));
  return (await res.json()) as T;
};

export const fetchBadgesForUsers = async (
  userIds: string[]
): Promise<Record<string, BadgeView[]>> => {
  const ids = [...new Set(userIds.filter(Boolean))].slice(0, 40);
  if (ids.length === 0) return {};
  const res = await authFetch(`/api/accounts/badges?ids=${encodeURIComponent(ids.join(','))}`);
  const data = await parseJson<{ badgesByUser?: Record<string, BadgeView[]> }>(
    res,
    'Không tải được huy hiệu người chơi'
  );
  return data.badgesByUser || {};
};

export const fetchAuthMe = async (): Promise<AuthUser | null> => {
  const res = await authFetch('/api/auth/me');
  const data = await parseJson<{ user: AuthUser | null }>(res, 'Không thể kiểm tra đăng nhập');
  return data.user;
};

export const loginRequest = async (username: string, password: string): Promise<AuthUser> => {
  const res = await authFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  const data = await parseJson<{ user: AuthUser }>(res, 'Đăng nhập thất bại');
  return data.user;
};

export const registerRequest = async (
  username: string,
  password: string,
  displayName: string,
  gameId?: string
): Promise<AuthUser> => {
  const res = await authFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, displayName, gameId }),
  });
  const data = await parseJson<{ user: AuthUser }>(res, 'Đăng ký thất bại');
  return data.user;
};

export const logoutRequest = async (): Promise<void> => {
  await authFetch('/api/auth/logout', { method: 'POST' });
};

export const changePasswordRequest = async (
  currentPassword: string,
  newPassword: string
): Promise<void> => {
  const res = await authFetch('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) throw new Error(await readApiError(res, 'Không thể đổi mật khẩu'));
};

const loadAccountStats = async (
  key: string,
  url: string,
  fallback: string,
  force: boolean
): Promise<AccountStatsView> => {
  const cached = queryCache.get<AccountStatsView>(key);
  if (cached && !force && queryCache.isFresh(key, CACHE_TTL.accountStats)) {
    return cached.data;
  }
  const entry = await queryCache.fetch(key, async () => {
    const res = await authFetch(url);
    const data = await parseJson<{ account: AccountStatsView }>(res, fallback);
    return data.account;
  });
  return entry.data;
};

export const fetchAccountStats = async (
  userId: string,
  windowSize = 5,
  options: { force?: boolean; season?: string } = {}
): Promise<AccountStatsView> => {
  const season = options.season || 'current';
  return loadAccountStats(
    queryKeys.accountStats(userId, windowSize, season),
    `/api/accounts/${encodeURIComponent(userId)}/stats?window=${windowSize}&season=${encodeURIComponent(season)}`,
    'Không thể tải thống kê người chơi',
    options.force === true
  );
};

export const fetchMyStats = async (
  windowSize = 5,
  options: { force?: boolean; season?: string } = {}
): Promise<AccountStatsView> => {
  const season = options.season || 'current';
  return loadAccountStats(
    queryKeys.accountStats('me', windowSize, season),
    `/api/accounts/me/stats?window=${windowSize}&season=${encodeURIComponent(season)}`,
    'Không thể tải thống kê của bạn',
    options.force === true
  );
};

export interface RivalBoardParams {
  page?: number;
  pageSize?: number;
  only?: 'met' | 'unmet';
  search?: string;
  season?: string;
}

const buildQuery = (params: Record<string, unknown>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
};

const loadPaged = async <T>(key: string, url: string, fallback: string, ttl: number): Promise<T> => {
  const cached = queryCache.get<T>(key);
  if (cached && queryCache.isFresh(key, ttl)) return cached.data;
  const entry = await queryCache.fetch(key, async () => {
    const res = await authFetch(url);
    return (await parseJson<T>(res, fallback)) as T;
  });
  return entry.data;
};

export const fetchRivalBoard = async (
  userId: string,
  params: RivalBoardParams = {}
): Promise<RivalBoardPage> => {
  const page = params.page ?? 0;
  const only = params.only ?? 'all';
  const search = params.search ?? '';
  return loadPaged<RivalBoardPage>(
    queryKeys.rivals(userId, page, only, search, params.season || 'current'),
    `/api/accounts/${encodeURIComponent(userId)}/rivals${buildQuery({ ...params, page, only: params.only, season: params.season || 'current' })}`,
    'Không thể tải danh sách đối đầu',
    CACHE_TTL.rivals
  );
};

export interface ProfileFormParams {
  page?: number;
  pageSize?: number;
  result?: 'WIN' | 'LOSS' | 'DRAW' | 'NONE';
  format?: 'SOLO' | 'DUO' | 'SQUAD';
  room?: string;
  from?: number;
  to?: number;
  season?: string;
}

export const fetchProfileForm = async (
  userId: string,
  params: ProfileFormParams = {}
): Promise<ProfileFormPage> => {
  const page = params.page ?? 0;
  const season = params.season || 'current';
  const filters = JSON.stringify([
    params.result ?? '',
    params.format ?? '',
    params.room ?? '',
    params.pageSize ?? 20,
    params.from ?? '',
    params.to ?? '',
    season,
  ]);
  return loadPaged<ProfileFormPage>(
    queryKeys.profileForm(userId, page, filters),
    `/api/accounts/${encodeURIComponent(userId)}/form${buildQuery({ ...params, page, season })}`,
    'Không thể tải lịch sử phong độ',
    CACHE_TTL.profileForm
  );
};

export interface IdleRosterEntry {
  id: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
}

export interface IdleRoster {
  total: number;
  truncated: boolean;
  entries: IdleRosterEntry[];
}

/** Những tài khoản chưa vào phòng — lobby dùng để host biết ai còn thiếu. */
export const fetchIdleRoster = async (
  roomCode: string,
  options: { force?: boolean } = {}
): Promise<IdleRoster> => {
  const key = queryKeys.idleRoster(roomCode);
  if (!options.force && queryCache.isFresh(key, CACHE_TTL.idleRoster)) {
    const cached = queryCache.get<IdleRoster>(key);
    if (cached) return cached.data;
  }
  const entry = await queryCache.fetch(key, async () => {
    const res = await authFetch(`/api/accounts/roster?room=${encodeURIComponent(roomCode)}`);
    return parseJson<IdleRoster>(res, 'Không tải được danh sách người chưa vào phòng');
  });
  return entry.data;
};

export const updateProfileRequest = async (input: {
  displayName: string;
  avatarUrl?: string;
  gameId?: string;
}): Promise<AuthUser> => {
  const res = await authFetch('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ user: AuthUser }>(res, 'Không thể cập nhật hồ sơ');
  return data.user;
};

/** Gửi ảnh thô lên server, trả URL /media/avatars/... — không đi qua authFetch vì cần Content-Type ảnh. */
export const uploadAvatar = async (file: Blob): Promise<string> => {
  const res = await fetch(`${serverUrl}/api/auth/avatar`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const data = await parseJson<{ avatarUrl?: string }>(res, 'Không thể tải ảnh đại diện');
  if (!data?.avatarUrl) throw new Error('Máy chủ không trả về đường dẫn ảnh');
  return data.avatarUrl;
};
