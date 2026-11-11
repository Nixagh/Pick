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
  buildRivals,
} from '../services/leaderboard/placements';
import { badgeService } from '../services/badges/badgeService';
import { RoomService } from '../services/roomService';
import { buildIdleRoster } from '../services/room/idleRoster';

export const accountRouter = Router();

const roomService = new RoomService();

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;

const readWindow = (raw: unknown): number => {
  const value = Number(raw);
  return clampLeaderboardWindow(Number.isFinite(value) ? value : 5);
};

const buildAccountStatsView = async (userId: string, windowSize: number) => {
  const [source, badges] = await Promise.all([
    getLeaderboardSource(),
    badgeService.getBadgeViewsForUser(userId),
  ]);
  const accounts = buildAccountLookup(source.users);
  const account = accounts.byId.get(userId);
  if (!account) throw new HttpError('Không tìm thấy tài khoản', 404);
  const placements = buildPlacementMap(source.rooms);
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
    stats: buildAccountStats(source.rooms, account, accounts, windowSize),
    profile: buildAccountProfileStats(placements, userId),
    rivals: buildRivals(source.rooms, rivalProfiles, userId, 6),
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
    return res.json({ account: await buildAccountStatsView(user.id, readWindow(req.query.window)) });
  } catch (err: any) {
    return sendError(res, err);
  }
});

accountRouter.get('/:id/stats', async (req, res) => {
  try {
    const userId = String(req.params.id);
    if (!OBJECT_ID_REGEX.test(userId)) throw new HttpError('Không tìm thấy tài khoản', 404);
    return res.json({ account: await buildAccountStatsView(userId, readWindow(req.query.window)) });
  } catch (err: any) {
    return sendError(res, err);
  }
});
