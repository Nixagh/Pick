import { Router } from 'express';
import { mongoStore } from '../store/mongoStore';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import {
  ProfileError,
  ensureProfilesForRankings,
  getMyProfile,
  getProfileDetail,
  searchProfiles,
} from '../services/playerProfileService';
import { clampLeaderboardWindow } from '../services/leaderboardService';

export const profileRouter = Router();

const sendError = (res: any, err: any): void => {
  const status = err instanceof ProfileError ? err.statusCode : 500;
  if (status >= 500) console.error('Profile error:', err);
  res.status(status).json({ error: err?.message || 'Đã xảy ra lỗi' });
};

profileRouter.get('/', async (req, res) => {
  try {
    try {
      await ensureProfilesForRankings(await mongoStore.getAllFinishedRankings());
    } catch (profileError) {
      console.error('Failed to sync profiles from rankings:', profileError);
    }

    const search = String(req.query.search || '');
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || '30'), 10) || 30, 1), 100);
    const profiles = await searchProfiles(search, limit);
    return res.json({ profiles });
  } catch (err: any) {
    return sendError(res, err);
  }
});

profileRouter.get('/me', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const profile = await getMyProfile(user.id);
    if (!profile) return res.json({ profile: null });

    const windowParam = Number(req.query.window);
    const windowSize = clampLeaderboardWindow(Number.isFinite(windowParam) ? windowParam : 5);
    const rooms = await mongoStore.getAllFinishedRankings();
    return res.json({ profile: await getProfileDetail(profile.id, rooms, windowSize) });
  } catch (err: any) {
    return sendError(res, err);
  }
});

profileRouter.get('/:id', async (req, res) => {
  try {
    const windowParam = Number(req.query.window);
    const windowSize = clampLeaderboardWindow(Number.isFinite(windowParam) ? windowParam : 5);
    const rooms = await mongoStore.getAllFinishedRankings();
    const profile = await getProfileDetail(String(req.params.id), rooms, windowSize);
    return res.json({ profile });
  } catch (err: any) {
    return sendError(res, err);
  }
});
