import { Router } from 'express';
import { mongoStore } from '../store/mongoStore';
import {
  buildAccountLookup,
  buildCheatSheet,
  buildLeaderboard,
  clampLeaderboardWindow,
} from '../services/leaderboardService';
import { UserRepository } from '../repositories/UserRepository';

export const leaderboardRouter = Router();

const userRepository = new UserRepository();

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

    return res.json({
      window: windowSize,
      players: buildLeaderboard(rooms, accounts, windowSize, limit),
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
