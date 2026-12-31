import { Router, type Request } from 'express';
import { createRateLimiter } from '../middleware/rateLimit';
import { roundStatsService, assertRoundStatsPvpId } from '../services/roundStats/roundStatsService';
import { seasonService } from '../services/seasons/seasonService';
import { mongoStore } from '../store/mongoStore';
import { RoundStatsMatchModel } from '../models/RoundStatsMatch.model';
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

/**
 * GET /api/round-stats/rooms?page&limit&q&season — danh sách phòng đã lưu pvpId theo từng đợt.
 * Đăng ký TRƯỚC các route /:pvpId để "rooms" không bị hiểu nhầm thành pvpId.
 */
roundStatsRouter.get('/rooms', readLimiter, async (req, res) => {
  try {
    const rawPage = Number.parseInt(req.query.page as string, 10);
    const rawLimit = Number.parseInt(req.query.limit as string, 10);
    const page = Number.isFinite(rawPage) ? Math.min(Math.max(1, rawPage), 10_000) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, rawLimit), 50) : 10;
    const search = typeof req.query.q === 'string' ? req.query.q : '';
    // Mặc định xem mọi mùa vì pvpId mới được lưu gần đây, lọc mùa hiện tại dễ làm trống danh sách.
    const scope = await seasonService.resolveScope(
      typeof req.query.season === 'string' ? req.query.season : 'all',
    );
    const { rooms, total } = await mongoStore.findRoomsWithPvpId(page, limit, {
      search,
      range: scope.range,
    });

    const pvpIds = rooms
      .flatMap((room: any) => room?.matchSummary?.ranking?.matches || [])
      .map((match: any) => (typeof match?.pvpId === 'string' ? match.pvpId : ''))
      .filter(Boolean);
    const storedDocs = pvpIds.length
      ? await RoundStatsMatchModel.find({ pvpId: { $in: pvpIds } }).select('pvpId').lean()
      : [];
    const stored = new Set(storedDocs.map((doc: any) => String(doc.pvpId)));

    return res.json({
      rooms: rooms.map((room: any) => {
        const matches = Array.isArray(room?.matchSummary?.ranking?.matches)
          ? room.matchSummary.ranking.matches
          : [];
        return {
          code: String(room.code || ''),
          finishedAt: room?.matchSummary?.finishedAt || room?.createdAt || null,
          hostDisplayName: room?.hostDisplayName || null,
          teamNames: [room?.config?.team1Name, room?.config?.team2Name].filter(Boolean),
          rounds: [1, 2, 3]
            .map((roundNumber) => {
              const match = matches.find((item: any) => item?.roundNumber === roundNumber);
              const pvpId = typeof match?.pvpId === 'string' && match.pvpId ? match.pvpId : null;
              return pvpId ? { round: roundNumber, pvpId, stored: stored.has(pvpId) } : null;
            })
            .filter(Boolean),
        };
      }),
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      season: scope.season,
      seasonAll: scope.season === null,
    });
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
