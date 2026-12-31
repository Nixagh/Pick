import { Router, type Request } from 'express';
import { createRateLimiter } from '../middleware/rateLimit';
import { roundStatsService, assertRoundStatsPvpId } from '../services/roundStats/roundStatsService';
import { config } from '../config';
import { HttpError } from '../utils/httpError';

export const roundStatsRouter = Router();

const fetchLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 20,
  message: 'Bạn yêu cầu tải round stats quá nhanh, thử lại sau ít phút',
  keyPrefix: 'round-stats-fetch:',
});

const readLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 180,
  message: 'Bạn đọc round stats quá nhanh, thử lại sau',
  keyPrefix: 'round-stats-read:',
});

const sendError = (res: any, err: any): void => {
  const tooLarge = err?.type === 'entity.too.large';
  const status = tooLarge ? 413 : err instanceof HttpError ? err.statusCode : 500;
  if (status >= 500) console.error('[round-stats] Lỗi API:', err?.message || err);
  res.status(status).json({
    error: tooLarge ? 'Dữ liệu gửi lên quá lớn' : err?.message || 'Không xử lý được round statistics',
    ...(err?.code ? { code: err.code } : {}),
  });
};

/** Chỉ admin được ép tải lại từ upstream; so khớp cùng quy ước middleware requireAdmin. */
const isAdminRequest = (req: Request): boolean => {
  if (!config.adminToken) return true;
  return (req.header('x-admin-token') || '') === config.adminToken;
};

const wantsRefresh = (raw: unknown): boolean => raw === true || raw === '1' || raw === 'true';

/** POST /api/round-stats { pvpId, refresh? } — kích hoạt lấy dữ liệu trận rồi trả summary. */
roundStatsRouter.post('/', fetchLimiter, async (req, res) => {
  try {
    const pvpId = assertRoundStatsPvpId(req.body?.pvpId);
    const refresh = wantsRefresh(req.body?.refresh);
    if (refresh && !isAdminRequest(req)) {
      throw new HttpError('Chỉ admin mới ép tải lại dữ liệu trận', 403, 'REFRESH_FORBIDDEN');
    }
    const summary = await roundStatsService.getSummary(pvpId, { force: refresh });
    return res.json(summary);
  } catch (err: any) {
    return sendError(res, err);
  }
});

roundStatsRouter.get('/:pvpId/rounds/:n', readLimiter, async (req, res) => {
  try {
    return res.json(await roundStatsService.getRound(req.params.pvpId, req.params.n));
  } catch (err: any) {
    return sendError(res, err);
  }
});

roundStatsRouter.get('/:pvpId/players/:gameId', readLimiter, async (req, res) => {
  try {
    return res.json(
      await roundStatsService.getPlayerTimeline(req.params.pvpId, String(req.params.gameId || '')),
    );
  } catch (err: any) {
    return sendError(res, err);
  }
});

roundStatsRouter.get('/:pvpId/dict', readLimiter, async (req, res) => {
  try {
    return res.json(await roundStatsService.getDict(req.params.pvpId));
  } catch (err: any) {
    return sendError(res, err);
  }
});

/** GET /api/round-stats/:pvpId — summary; chưa có trong DB thì tự tải upstream (như POST). */
roundStatsRouter.get('/:pvpId', fetchLimiter, async (req, res) => {
  try {
    const refresh = wantsRefresh(req.query.refresh);
    if (refresh && !isAdminRequest(req)) {
      throw new HttpError('Chỉ admin mới ép tải lại dữ liệu trận', 403, 'REFRESH_FORBIDDEN');
    }
    return res.json(await roundStatsService.getSummary(req.params.pvpId, { force: refresh }));
  } catch (err: any) {
    return sendError(res, err);
  }
});
