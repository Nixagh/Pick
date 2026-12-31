import { Router } from 'express';
import type { Player } from '@banpick/shared';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { HttpError } from '../utils/httpError';
import {
  buildAccountLookup,
  buildAccountStats,
  clampLeaderboardWindow,
} from '../services/leaderboard';
import { getLeaderboardSource } from '../services/leaderboard/sourceCache';
import {
  buildAccountProfileStats,
  buildPlacementMap,
  buildProfileFormPage,
  buildRivalBoard,
  buildRivals,
  countPlacementSeries,
  type PlacementSummary,
  type ProfileFormQuery,
  type RivalBoardQuery,
} from '../services/leaderboard/placements';
import { badgeService } from '../services/badges/badgeService';
import { seasonService } from '../services/seasons/seasonService';
import {
  filterRoomsBySeasonRange,
  scopeAccountsManualBySeason,
} from '../services/leaderboard/seasonScope';
import type { SeasonInfo, SeasonRange } from '@banpick/shared';
import { RoomService } from '../services/roomService';
import { buildIdleRoster } from '../services/room/idleRoster';

export const accountRouter = Router();

const roomService = new RoomService();

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;

const readWindow = (raw: unknown): number => {
  const value = Number(raw);
  return clampLeaderboardWindow(Number.isFinite(value) ? value : 5) ?? 5;
};

/** Index dựng từ snapshot leaderboard; dựng lại theo version + mùa để modal phân trang không lặp lại O(N). */
let placementIndex: {
  key: string;
  placements: Map<string, PlacementSummary>;
  totalSeries: number;
} | null = null;

const getPlacementIndex = (
  source: { rooms: any[]; version: number },
  range: SeasonRange | null,
) => {
  const key = `${source.version}:${range ? `${range.start}:${range.end}` : 'all'}`;
  if (!placementIndex || placementIndex.key !== key) {
    const rooms = filterRoomsBySeasonRange(source.rooms, range);
    const placements = buildPlacementMap(rooms);
    placementIndex = {
      key,
      placements,
      totalSeries: countPlacementSeries(placements),
    };
  }
  return placementIndex;
};

const readPageParams = (query: Record<string, unknown>): RivalBoardQuery & ProfileFormQuery => ({
  page: Number.isFinite(Number(query.page)) ? Number(query.page) : 0,
  pageSize: Number.isFinite(Number(query.pageSize)) ? Number(query.pageSize) : 25,
  search: typeof query.search === 'string' ? query.search : undefined,
  only: query.only === 'met' || query.only === 'unmet' ? query.only : undefined,
  result:
    query.result === 'WIN' || query.result === 'LOSS' || query.result === 'DRAW' || query.result === 'NONE'
      ? query.result
      : undefined,
  format:
    query.format === 'SOLO' || query.format === 'DUO' || query.format === 'SQUAD' ? query.format : undefined,
  from: Number.isFinite(Number(query.from)) ? Number(query.from) : undefined,
  to: Number.isFinite(Number(query.to)) ? Number(query.to) : undefined,
  room: typeof query.room === 'string' && query.room.trim() ? query.room.trim().toUpperCase() : undefined,
});

const buildAccountStatsView = async (
  userId: string,
  windowSize: number,
  season: { range: SeasonRange | null; season: SeasonInfo | null },
) => {
  const [source, badges] = await Promise.all([
    getLeaderboardSource(),
    badgeService.getBadgeViewsForUser(userId),
  ]);
  const rooms = filterRoomsBySeasonRange(source.rooms, season.range);
  const scopedAccounts = scopeAccountsManualBySeason(buildAccountLookup(source.users), season.range);
  const accounts = scopedAccounts;
  const account = accounts.byId.get(userId);
  if (!account) throw new HttpError('Không tìm thấy tài khoản', 404);
  const index = getPlacementIndex(source, season.range);
  const rivalProfiles = new Map(
    [...accounts.byId].map(([id, entry]) => [
      id,
      { displayName: entry.displayName, avatarUrl: entry.avatarUrl },
    ])
  );

  return {
    userId: account.id,
    username: account.username,
    displayName: account.displayName,
    avatarUrl: account.avatarUrl,
    cosmetics: account.cosmetics,
    season: season.season,
    seasonAll: season.season === null,
    stats: buildAccountStats(rooms, account, accounts, windowSize),
    profile: buildAccountProfileStats(index.placements, userId, { totalSeries: index.totalSeries }),
    rivals: buildRivals(rooms, rivalProfiles, userId, 6),
    totalSeries: index.totalSeries,
    badges,
  };
};

const sendError = (res: any, err: any): any => {
  const status = err instanceof HttpError ? err.statusCode : 500;
  if (status >= 500) console.error('Account stats error:', err);
  return res.status(status).json({ error: err?.message || 'Đã xảy ra lỗi' });
};

/**
 * Danh tính những tài khoản chưa vào phòng, cho lobby hiển thị "ai còn thiếu".
 * Chỉ trả tên + avatar + ngoại trang, không điểm, không game ID; requireAuth vì
 * vào phòng vốn đã cần cookie đăng nhập (socketHandler JOIN_ROOM).
 */
accountRouter.get('/roster', requireAuth, async (req, res) => {
  try {
    const code = String(req.query.room || '').trim().toUpperCase();
    if (!ROOM_CODE_REGEX.test(code)) throw new HttpError('Mã phòng không hợp lệ', 400);
    const room = roomService.getRoom(code);
    if (!room) throw new HttpError('Phòng không tồn tại', 404);

    const source = await getLeaderboardSource();
    const accounts = buildAccountLookup(source.users);
    const identities = [...accounts.byId.values()].map((account) => ({
      id: account.id,
      displayName: account.displayName,
      ...(account.avatarUrl ? { avatarUrl: account.avatarUrl } : {}),
      ...(account.cosmetics ? { cosmetics: account.cosmetics } : {}),
    }));

    return res.json(
      buildIdleRoster(
        identities,
        room.allPlayers.map((player: Player) => ({
          userId: player.userId,
          displayName: player.displayName,
        }))
      )
    );
  } catch (err: any) {
    return sendError(res, err);
  }
});

// Huy hiệu công khai cho danh sách người chơi (recap trận); không lộ dữ liệu tài khoản khác.
accountRouter.get('/badges', async (req, res) => {  try {
    const ids = [
      ...new Set(
        String(req.query.ids || '')
          .split(',')
          .map((id) => id.trim())
          .filter((id) => OBJECT_ID_REGEX.test(id))
      ),
    ].slice(0, 40);
    const badgesByUser = await badgeService.getBadgeViewsForUsers(ids);
    return res.json({ badgesByUser: Object.fromEntries(badgesByUser) });
  } catch (err: any) {
    return sendError(res, err);
  }
});

accountRouter.get('/me/stats', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const season = await seasonService.resolveScope(req.query.season);
    return res.json({
      account: await buildAccountStatsView(user.id, readWindow(req.query.window), season),
    });
  } catch (err: any) {
    return sendError(res, err);
  }
});

accountRouter.get('/:id/stats', async (req, res) => {
  try {
    const userId = String(req.params.id);
    if (!OBJECT_ID_REGEX.test(userId)) throw new HttpError('Không tìm thấy tài khoản', 404);
    const season = await seasonService.resolveScope(req.query.season);
    return res.json({
      account: await buildAccountStatsView(userId, readWindow(req.query.window), season),
    });
  } catch (err: any) {
    return sendError(res, err);
  }
});

/** Bảng đối đầu đầy đủ (đã gặp trước, chưa gặp sau) — tách khỏi payload hồ sơ để không nặng trang mở đầu. */
accountRouter.get('/:id/rivals', async (req, res) => {
  try {
    const userId = String(req.params.id);
    if (!OBJECT_ID_REGEX.test(userId)) throw new HttpError('Không tìm thấy tài khoản', 404);
    const source = await getLeaderboardSource();
    const season = await seasonService.resolveScope(req.query.season);
    const accounts = scopeAccountsManualBySeason(buildAccountLookup(source.users), season.range);
    if (!accounts.byId.get(userId)) throw new HttpError('Không tìm thấy tài khoản', 404);
    const profiles = new Map(
      [...accounts.byId].map(([id, entry]) => [id, { displayName: entry.displayName, avatarUrl: entry.avatarUrl }])
    );
    const board = buildRivalBoard(
      filterRoomsBySeasonRange(source.rooms, season.range),
      profiles,
      userId,
      readPageParams(req.query as Record<string, unknown>)
    );
    return res.json({ ...board, season: season.season, seasonAll: season.season === null });
  } catch (err: any) {
    return sendError(res, err);
  }
});

/** Phong độ đầy đủ theo series đã chốt, phân trang + lọc; mặc định 20 dòng một trang. */
accountRouter.get('/:id/form', async (req, res) => {
  try {
    const userId = String(req.params.id);
    if (!OBJECT_ID_REGEX.test(userId)) throw new HttpError('Không tìm thấy tài khoản', 404);
    const source = await getLeaderboardSource();
    if (!buildAccountLookup(source.users).byId.get(userId)) {
      throw new HttpError('Không tìm thấy tài khoản', 404);
    }
    const index = getPlacementIndex(source, (await seasonService.resolveScope(req.query.season)).range);
    const query = readPageParams(req.query as Record<string, unknown>);
    return res.json({
      ...buildProfileFormPage(index.placements, userId, { ...query, pageSize: Number.isFinite(Number(req.query.pageSize)) ? Number(req.query.pageSize) : 20 }),
      totalSeries: index.totalSeries,
    });
  } catch (err: any) {
    return sendError(res, err);
  }
});
