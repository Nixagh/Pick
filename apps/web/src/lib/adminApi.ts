const ADMIN_TOKEN_KEY = 'banpick_admin_token';

export interface ManualRankingView {
  wins: number;
  losses: number;
  draws: number;
  points: number[];
  updatedAt?: string;
}

export const getAdminToken = (): string => {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setAdminToken = (token: string): void => {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {}
};

export const adminFetch = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
  const token = getAdminToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('x-admin-token', token);
  return fetch(input, { ...init, headers });
};
