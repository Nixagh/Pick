import { Router } from 'express';
import { mongoStore } from '../store/mongoStore';
import {
  buildAccountLookup,
  buildCheatSheet,
  buildLeaderboardView,
  clampLeaderboardWindow,
} from '../services/leaderboard';
import { LeaderboardSort } from '../services/leaderboard/types';
import { UserRepository } from '../repositories/UserRepository';

export const leaderboardRouter = Router();

const userRepository = new UserRepository();

const parseSort = (query: Record<string, unknown>): LeaderboardSort => {
  const rawKey = String(query.sort || 'avg');
  const key: LeaderboardSort['key'] =
    rawKey === 'wins' || rawKey === 'losses' || rawKey === 'draws' || rawKey === 'matches'
      ? rawKey
      : 'avg';
  const order: LeaderboardSort['order'] =
    query.order === 'desc' ? 'desc' : query.order === 'asc' ? 'asc' : key === 'avg' ? 'asc' : 'desc';
  return { key, order };
};

leaderboardRouter.get('/', async (req, res) => {
  try {
    const windowParam = Number(req.query.window);
    const limitParam = Number(req.query.limit);
    const windowSize = clampLeaderboardWindow(Number.isFinite(windowParam) ? windowParam : 5);
    const limit = Math.min(Math.max(Math.trunc(limitParam) || 50, 1), 200);

    const [rooms, users] = await Promise.all([
      mongoStore.getAllFinishedRankings(),
      userRepository.findAccounts(),
    ]);
    const accounts = buildAccountLookup(users);
    const result = buildLeaderboardView(rooms, accounts, {
      windowSize,
      limit,
      sort: parseSort(req.query as unknown as Record<string, unknown>),
    });

    return res.json({
      window: result.window,
      players: result.players,
      badges: result.badges,
      total: result.total,
      sort: result.sort,
      generatedAt: Date.now(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

const parseTimestamp = (raw: unknown): number | undefined => {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
};

leaderboardRouter.get('/cheatsheet', async (req, res) => {
  try {
    const windowParam = Number(req.query.window);
    const limitParam = Number(req.query.limit);
    const windowSize = clampLeaderboardWindow(Number.isFinite(windowParam) ? windowParam : 5);
    const limit = Math.min(Math.max(Math.trunc(limitParam) || 5, 1), 50);
    const from = parseTimestamp(req.query.from);
    const to = parseTimestamp(req.query.to);

    const [rooms, users] = await Promise.all([
      mongoStore.getAllFinishedRankings(),
      userRepository.findAccounts(),
    ]);
    const accounts = buildAccountLookup(users);
    const sheet = buildCheatSheet(rooms, accounts, { windowSize, limit, from, to });

    return res.json({ ...sheet, limit, generatedAt: Date.now() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});
