import { queryCache } from '@banpick/shared';
import type { BadgeView, PlayerCosmetics } from '@banpick/shared';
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
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
  recentMatches: RecentMatchRecord[];
}

export interface AccountStatsView {
  userId: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  stats: AccountStats;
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
  options: { force?: boolean } = {}
): Promise<AccountStatsView> =>
  loadAccountStats(
    queryKeys.accountStats(userId, windowSize),
    `/api/accounts/${encodeURIComponent(userId)}/stats?window=${windowSize}`,
    'Không thể tải thống kê người chơi',
    options.force === true
  );

export const fetchMyStats = async (
  windowSize = 5,
  options: { force?: boolean } = {}
): Promise<AccountStatsView> =>
  loadAccountStats(
    queryKeys.accountStats('me', windowSize),
    `/api/accounts/me/stats?window=${windowSize}`,
    'Không thể tải thống kê của bạn',
    options.force === true
  );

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
