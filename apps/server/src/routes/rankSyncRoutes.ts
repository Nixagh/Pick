import { Router } from 'express';
import { rankSyncService } from '../services/rankSyncService';
import { HttpError } from '../utils/httpError';

export const rankSyncRouter = Router();

// Chỉ đọc dữ liệu từ adapter lịch sử trận: không yêu cầu header xác thực, không ghi DB.
rankSyncRouter.post('/', async (req, res) => {
  try {
    const result = await rankSyncService.syncLatest(req.body || {});
    return res.json({ success: true, ...result });
  } catch (err: any) {
    if (!(err instanceof HttpError)) {
      console.error('rank-sync failed:', err);
    }
    const status = err instanceof HttpError ? err.statusCode : 500;
    return res.status(status).json({
      error: err instanceof HttpError ? err.message : 'Không đồng bộ được thứ hạng từ game',
      ...(err?.code ? { code: err.code } : {}),
    });
  }
});
