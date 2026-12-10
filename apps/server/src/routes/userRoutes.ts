import { Response, Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { suggestUsers } from '../services/userSuggestService';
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
