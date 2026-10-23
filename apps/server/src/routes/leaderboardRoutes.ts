import { Router } from 'express';
import { mongoStore } from '../store/mongoStore';
import { buildLeaderboard, clampLeaderboardWindow, ProfileLookup } from '../services/leaderboardService';
import { ensureProfilesForRankings } from '../services/playerProfileService';

export const leaderboardRouter = Router();

leaderboardRouter.get('/', async (req, res) => {
  try {
    const windowParam = Number(req.query.window);
    const limitParam = Number(req.query.limit);
    const windowSize = clampLeaderboardWindow(Number.isFinite(windowParam) ? windowParam : 5);
    const limit = Math.min(Math.max(Math.trunc(limitParam) || 50, 1), 200);

    const rooms = await mongoStore.getAllFinishedRankings();
    let profilesByKey: Map<string, ProfileLookup> | undefined;
    try {
      profilesByKey = await ensureProfilesForRankings(rooms);
    } catch (profileError) {
      console.error('Failed to resolve player profiles for leaderboard:', profileError);
    }

    return res.json({
      window: windowSize,
      players: buildLeaderboard(rooms, windowSize, limit, profilesByKey),
      generatedAt: Date.now(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});
