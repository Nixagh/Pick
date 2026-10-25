import { Request, Response } from 'express';
import { config } from '../config';

export const AUTH_COOKIE = 'bp_token';

export const parseCookieHeader = (header?: string): Record<string, string> => {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    const name = part.slice(0, separator).trim();
    if (!name || cookies[name] !== undefined) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      cookies[name] = part.slice(separator + 1).trim();
    }
  }
  return cookies;
};

export const readCookie = (req: Request, name: string): string | null =>
  parseCookieHeader(req.headers.cookie)[name] || null;

const cookieBase = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.httpsEnabled,
  path: '/',
};

export const setAuthCookie = (res: Response, token: string): void => {
  res.cookie(AUTH_COOKIE, token, {
    ...cookieBase,
    maxAge: config.jwtExpiresDays * 24 * 60 * 60 * 1000,
  });
};

export const clearAuthCookie = (res: Response): void => {
  res.clearCookie(AUTH_COOKIE, cookieBase);
};
