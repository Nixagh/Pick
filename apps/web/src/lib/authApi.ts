const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

export interface AuthProfileView {
  id: string;
  canonicalName: string;
  displayName: string;
  aliases: string[];
  avatarUrl?: string;
  claimStatus: string;
  claimed: boolean;
}

export interface AuthUser {
  id: string;
  username?: string;
  displayName: string;
  role: string;
  score: number;
  avatarUrl?: string;
  profile: AuthProfileView | null;
  legacyLinked: boolean;
  legacyProfileName?: string;
  legacyLinkedAt?: string;
}

export interface LegacyProfileView {
  id: string;
  displayName: string;
  score: number;
  avatarUrl?: string;
  createdAt?: string;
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

export interface ProfileStats {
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

export interface ProfileDetail extends AuthProfileView {
  stats: ProfileStats;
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
  displayName: string
): Promise<AuthUser> => {
  const res = await authFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, displayName }),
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

export const fetchProfileDetail = async (profileId: string, windowSize = 5): Promise<ProfileDetail> => {
  const res = await authFetch(`/api/profiles/${encodeURIComponent(profileId)}?window=${windowSize}`);
  const data = await parseJson<{ profile: ProfileDetail }>(res, 'Không thể tải hồ sơ');
  return data.profile;
};

export const fetchMyProfile = async (windowSize = 5): Promise<ProfileDetail | null> => {
  const res = await authFetch(`/api/profiles/me?window=${windowSize}`);
  const data = await parseJson<{ profile: ProfileDetail | null }>(res, 'Không thể tải hồ sơ của bạn');
  return data.profile;
};

export const updateProfileRequest = async (input: {
  displayName: string;
  score?: number;
  avatarUrl?: string;
}): Promise<AuthUser> => {
  const res = await authFetch('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ user: AuthUser }>(res, 'Không thể cập nhật hồ sơ');
  return data.user;
};

export interface LegacyProfilePage {
  profiles: LegacyProfileView[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const searchLegacyProfilesRequest = async (
  search: string,
  page = 1,
  limit = 10
): Promise<LegacyProfilePage> => {
  const res = await authFetch(
    `/api/auth/legacy-profiles?search=${encodeURIComponent(search)}&page=${page}&limit=${limit}`
  );
  return parseJson<LegacyProfilePage>(res, 'Không thể tìm hồ sơ cũ');
};

export const linkLegacyProfileRequest = async (legacyIds: string[]): Promise<AuthUser> => {
  const res = await authFetch('/api/auth/link-legacy', {
    method: 'POST',
    body: JSON.stringify({ legacyIds }),
  });
  const data = await parseJson<{ user: AuthUser }>(res, 'Không thể liên kết hồ sơ cũ');
  return data.user;
};
