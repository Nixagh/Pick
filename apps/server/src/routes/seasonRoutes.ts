import { Router } from 'express';
import { seasonService } from '../services/seasons/seasonService';
import { HttpError } from '../utils/httpError';

export const seasonRouter = Router();

const sendError = (res: any, err: any): void => {
  const status = err instanceof HttpError ? err.statusCode : 500;
  if (status >= 500) console.error('Season error:', err);
  res.status(status).json({ error: err?.message || 'Đã xảy ra lỗi' });
};

/** Danh sách mùa kèm mùa đang mở; mùa tự động theo năm được tạo lười ở đây. */
seasonRouter.get('/', (_req, res) => {
  try {
    return res.json(seasonService.list());
  } catch (err: any) {
    return sendError(res, err);
  }
});
