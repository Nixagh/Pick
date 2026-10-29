import { Router } from 'express';
import { mongoStore } from '../store/mongoStore';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { UserRepository } from '../repositories/UserRepository';
import { HttpError } from '../utils/httpError';
import {
  buildAccountLookup,
  buildAccountStats,
  clampLeaderboardWindow,
} from '../services/leaderboard';
import { badgeService } from '../services/badges/badgeService';

export const accountRouter = Router();

const userRepository = new UserRepository();

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const readWindow = (raw: unknown): number => {
  const value = Number(raw);
  return clampLeaderboardWindow(Number.isFinite(value) ? value : 5);
};

const buildAccountStatsView = async (userId: string, windowSize: number) => {
  const [rooms, users, badges] = await Promise.all([
    mongoStore.getAllFinishedRankings(),
    userRepository.findAccounts(),
    badgeService.getBadgeViewsForUser(userId),
  ]);
  const accounts = buildAccountLookup(users);
  const account = accounts.byId.get(userId);
  if (!account) throw new HttpError('Không tìm thấy tài khoản', 404);

  return {
    userId: account.id,
    username: account.username,
    displayName: account.displayName,
    avatarUrl: account.avatarUrl,
    stats: buildAccountStats(rooms, account, accounts, windowSize),
    badges,
  };
};

const sendError = (res: any, err: any): any => {
  const status = err instanceof HttpError ? err.statusCode : 500;
  if (status >= 500) console.error('Account stats error:', err);
  return res.status(status).json({ error: err?.message || 'Đã xảy ra lỗi' });
};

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
