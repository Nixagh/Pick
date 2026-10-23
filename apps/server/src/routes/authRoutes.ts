import { Router } from 'express';
import { authService } from '../services/authService';
import { requireAuth, AuthedRequest, optionalAuth } from '../middleware/auth';
import { clearAuthCookie, setAuthCookie } from '../utils/authCookie';
import { ProfileError } from '../services/playerProfileService';

export const authRouter = Router();

const WINDOW_MS = 15 * 60 * 1000;
const buckets = new Map<string, { count: number; resetAt: number }>();

const allowRequest = (key: string, limit: number): boolean => {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
};

const clientKey = (req: { ip?: string; socket?: { remoteAddress?: string } }): string =>
  req.ip || req.socket?.remoteAddress || 'unknown';

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 10 * 60 * 1000).unref();

const sendError = (res: any, err: any): void => {
  const status = err instanceof ProfileError ? err.statusCode : 500;
  if (status >= 500) console.error('Auth error:', err);
  res.status(status).json({ error: err?.message || 'Đã xảy ra lỗi' });
};

authRouter.post('/register', async (req, res) => {
  if (!allowRequest(`register:${clientKey(req)}`, 10)) {
    return res.status(429).json({ error: 'Quá nhiều yêu cầu, vui lòng thử lại sau ít phút' });
  }
  try {
    const { username, password, displayName } = req.body || {};
    const { user, token } = await authService.register(username, password, displayName);
    setAuthCookie(res, token);
    return res.status(201).json({ user });
  } catch (err: any) {
    return sendError(res, err);
  }
});

authRouter.post('/login', async (req, res) => {
  if (!allowRequest(`login:${clientKey(req)}`, 20)) {
    return res.status(429).json({ error: 'Quá nhiều lần đăng nhập, vui lòng thử lại sau ít phút' });
  }
  try {
    const { username, password } = req.body || {};
    const { user, token } = await authService.login(username, password);
    setAuthCookie(res, token);
    return res.json({ user });
  } catch (err: any) {
    return sendError(res, err);
  }
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  return res.json({ success: true });
});

authRouter.get('/me', optionalAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser;
    return res.json({ user: user || null });
  } catch (err: any) {
    return sendError(res, err);
  }
});

authRouter.patch('/profile', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const { displayName, score, avatarUrl } = req.body || {};
    if (displayName !== undefined && typeof displayName !== 'string') {
      return res.status(400).json({ error: 'Tên hiển thị không hợp lệ' });
    }
    if (avatarUrl !== undefined && typeof avatarUrl !== 'string') {
      return res.status(400).json({ error: 'Ảnh đại diện không hợp lệ' });
    }
    if (score !== undefined && typeof score !== 'number') {
      return res.status(400).json({ error: 'Điểm không hợp lệ' });
    }

    const updated = await authService.updateProfile(user.id, {
      ...(displayName !== undefined ? { displayName } : {}),
      ...(score !== undefined ? { score } : {}),
      ...(avatarUrl !== undefined ? { avatarUrl } : {}),
    });
    return res.json({ user: updated });
  } catch (err: any) {
    return sendError(res, err);
  }
});

authRouter.get('/legacy-profiles', requireAuth, async (req, res) => {
  try {
    const search = String(req.query.search || '');
    const page = Math.max(parseInt(String(req.query.page || '1'), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || '10'), 10) || 10, 1), 50);
    const result = await authService.searchLegacyProfiles(search, page, limit);
    return res.json(result);
  } catch (err: any) {
    return sendError(res, err);
  }
});

authRouter.post('/link-legacy', requireAuth, async (req, res) => {
  if (!allowRequest(`link-legacy:${clientKey(req)}`, 10)) {
    return res.status(429).json({ error: 'Quá nhiều yêu cầu, vui lòng thử lại sau ít phút' });
  }
  try {
    const user = (req as AuthedRequest).authUser!;
    const raw = req.body?.legacyIds ?? req.body?.legacyId;
    const legacyIds = (Array.isArray(raw) ? raw : [raw])
      .map((id) => String(id || '').trim())
      .filter(Boolean);
    const updated = await authService.linkLegacyProfiles(user.id, legacyIds);
    return res.json({ user: updated });
  } catch (err: any) {
    return sendError(res, err);
  }
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  if (!allowRequest(`password:${clientKey(req)}`, 10)) {
    return res.status(429).json({ error: 'Quá nhiều yêu cầu, vui lòng thử lại sau ít phút' });
  }
  try {
    const user = (req as AuthedRequest).authUser!;
    const { currentPassword, newPassword } = req.body || {};
    await authService.changePassword(user.id, currentPassword, newPassword);
    return res.json({ success: true });
  } catch (err: any) {
    return sendError(res, err);
  }
});
