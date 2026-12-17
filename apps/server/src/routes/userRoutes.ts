import { Response, Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { listRosterUsers, ROSTER_LIMIT, suggestUsers } from '../services/userSuggestService';
import { HttpError } from '../utils/httpError';

export const userRouter = Router();

// Ô gợi ý gửi theo từng nhịp gõ nên cần limiter riêng ngoài giới hạn chung của /api.
const suggestLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 60,
  message: 'Bạn tìm người quá nhanh, thử lại sau',
  keyPrefix: 'user-suggest:',
});

const sendError = (res: Response, err: any) => {
  const status = err instanceof HttpError ? err.statusCode : 400;
  if (status >= 500) console.error('Lỗi API tìm người dùng:', err);
  return res.status(status).json({ error: err?.message || 'Không tìm được người dùng' });
};

userRouter.get('/suggest', requireAuth, suggestLimiter, async (req, res) => {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    return res.json({ users: await suggestUsers(query) });
  } catch (err) {
    return sendError(res, err);
  }
});

// Bảng chia tiền cần cả danh tính để loại người đang có mặt trong phòng, không chỉ gõ mới thấy.
userRouter.get('/roster', requireAuth, async (req, res) => {
  try {
    const rawLimit = Number.parseInt(req.query.limit as string, 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(ROSTER_LIMIT, Math.max(1, rawLimit))
      : ROSTER_LIMIT;
    return res.json({ users: await listRosterUsers(limit) });
  } catch (err) {
    return sendError(res, err);
  }
});
