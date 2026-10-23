import { Router } from 'express';
import { AdminService } from '../services/adminService';
import { authService } from '../services/authService';
import { RoomService } from '../services/roomService';
import { requireAdmin } from '../middleware/adminAuth';
import { PlayerProfileRepository } from '../repositories/PlayerProfileRepository';
import { mongoStore } from '../store/mongoStore';
import {
  ProfileError,
  addAlias,
  adminUnclaimProfile,
  ensureProfilesForRankings,
  mergeProfiles,
  removeAlias,
  toProfileView,
} from '../services/playerProfileService';

export const adminRouter = Router();
const adminService = new AdminService();
const roomService = new RoomService();
const profileRepository = new PlayerProfileRepository();

const sendProfileError = (res: any, err: any): void => {
  const status = err instanceof ProfileError ? err.statusCode : 500;
  if (status >= 500) console.error('Admin profile error:', err);
  res.status(status).json({ error: err?.message || 'Đã xảy ra lỗi' });
};

adminRouter.use(requireAdmin);

// Get all users with server-side pagination
adminRouter.get('/users', async (req, res) => {
  try {
    const page = Math.max(1, Math.min(Number.parseInt(String(req.query.page ?? '1'), 10) || 1, 10_000));
    const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit ?? '10'), 10) || 10, 1), 100);
    const search = String(req.query.search || '').slice(0, 100);
    const rawType = String(req.query.type || 'all').toLowerCase();
    const type = rawType === 'new' || rawType === 'legacy' ? rawType : 'all';

    // If no pagination requested (e.g. backward compatibility), return all
    if (!req.query.page && !req.query.limit && !req.query.search && !req.query.type) {
      const users = await adminService.getAllUsers();
      return res.json({ users, total: users.length, page: 1, totalPages: 1 });
    }

    const { users, total } = await adminService.getUsersPaginated(page, limit, search, type);
    const totalPages = Math.ceil(total / limit) || 1;

    return res.json({ users, total, page, totalPages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Delete user
adminRouter.delete('/users/:id', async (req, res) => {
  try {
    const success = await adminService.deleteUser(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Không tìm thấy người dùng để xóa' });
    }
    return res.json({ success: true, message: 'Đã xóa người dùng thành công' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Update user score
adminRouter.patch('/users/:id', async (req, res) => {
  try {
    const { score } = req.body;
    if (typeof score !== 'number' || score < 0 || score > 30) {
      return res.status(400).json({ error: 'Score must be a number between 0 and 30' });
    }

    const user = await adminService.updateUserScore(req.params.id, score);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ success: true, user });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Cho phép tài khoản liên kết lại hồ sơ khách cũ (hồ sơ đã liên kết trước đó vẫn bị xóa)
adminRouter.post('/users/:id/reset-legacy-link', async (req, res) => {
  try {
    const success = await adminService.resetLegacyLink(String(req.params.id));
    if (!success) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản người chơi' });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Tìm hồ sơ khách cũ (phân trang) để admin gán cho tài khoản
adminRouter.get('/legacy-profiles', async (req, res) => {
  try {
    const search = String(req.query.search || '');
    const page = Math.max(parseInt(String(req.query.page || '1'), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || '10'), 10) || 10, 1), 50);
    return res.json(await authService.searchLegacyProfiles(search, page, limit));
  } catch (err: any) {
    return sendProfileError(res, err);
  }
});

// Admin liên kết hồ sơ cũ thay cho tài khoản (dùng chung quy tắc một lượt)
adminRouter.post('/users/:id/link-legacy', async (req, res) => {
  try {
    const raw = req.body?.legacyIds ?? req.body?.legacyId;
    const legacyIds = (Array.isArray(raw) ? raw : [raw])
      .map((id) => String(id || '').trim())
      .filter(Boolean);
    const user = await authService.linkLegacyProfiles(String(req.params.id), legacyIds);
    return res.json({ user });
  } catch (err: any) {
    return sendProfileError(res, err);
  }
});

// Sync Excel from SharePoint
adminRouter.post('/sync-excel', async (req, res) => {
  try {
    const { excelUrl, namesToSync } = req.body;
    if (!excelUrl) {
      return res.status(400).json({ error: 'Missing excelUrl' });
    }

    const result = await adminService.syncPointsFromExcel(excelUrl, namesToSync);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// In-memory or default spin config storage for Admin
let globalSpinConfig = {
  eventProbabilities: {
    ufo: 0.72,
    lightning: 0.07,
    sunbeam: 0.07,
    police: 0.07,
    tornado: 0.07,
  },
  defaultSpinMode: 'TRADITIONAL' as 'TRADITIONAL' | 'NEW_V2',
  defaultTheme: 'GLOOMY' as 'DAY' | 'NIGHT' | 'GLOOMY',
};

// Get Spin V2 Config
adminRouter.get('/spin-config', async (_req, res) => {
  try {
    return res.json({ config: globalSpinConfig });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Update Spin V2 Config
adminRouter.post('/spin-config', async (req, res) => {
  try {
    const { eventProbabilities, defaultSpinMode, defaultTheme } = req.body;
    if (eventProbabilities) {
      globalSpinConfig.eventProbabilities = {
        ...globalSpinConfig.eventProbabilities,
        ...eventProbabilities,
      };
    }
    if (defaultSpinMode) globalSpinConfig.defaultSpinMode = defaultSpinMode;
    if (defaultTheme) globalSpinConfig.defaultTheme = defaultTheme;

    return res.json({ success: true, config: globalSpinConfig });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});
// Admin xếp hạng / khóa trận trên màn hình Summary (dự phòng khi Host không thao tác được)
adminRouter.put('/rooms/:code/ranking/:round', async (req, res) => {
  try {
    const roomCode = req.params.code.toUpperCase().trim();
    const roundNumber = Number(req.params.round);
    const { playerIds, lock } = req.body || {};

    if (!Array.isArray(playerIds)) {
      return res.status(400).json({ error: 'playerIds phải là mảng' });
    }

    const room = roomService.getRoom(roomCode);
    if (!room) {
      return res.status(404).json({ error: 'Phòng không còn trong bộ nhớ (có thể đã quá 6 giờ)' });
    }

    const updatedRoom = lock
      ? await roomService.lockRankedMatch(roomCode, roundNumber, playerIds, 'ADMIN')
      : await roomService.saveRankedMatch(roomCode, roundNumber, playerIds, 'ADMIN');

    const io = req.app.get('io');
    if (io) io.to(roomCode).emit('ROOM_STATE_UPDATE', { state: updatedRoom });

    return res.json({ success: true, room: updatedRoom });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

adminRouter.post('/rooms/:code/ranking/:round/unlock', async (req, res) => {
  try {
    const roomCode = req.params.code.toUpperCase().trim();
    const roundNumber = Number(req.params.round);

    const room = roomService.getRoom(roomCode);
    if (!room) {
      return res.status(404).json({ error: 'Phòng không còn trong bộ nhớ (có thể đã quá 6 giờ)' });
    }

    const updatedRoom = await roomService.unlockRankedMatch(roomCode, roundNumber, 'ADMIN');
    const io = req.app.get('io');
    if (io) io.to(roomCode).emit('ROOM_STATE_UPDATE', { state: updatedRoom });

    return res.json({ success: true, room: updatedRoom });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// Thêm/sửa xếp hạng cho trận đã lưu trong Mongo (kể cả trận cũ chưa từng có xếp hạng)
adminRouter.put('/history/:id/ranking/:round', async (req, res) => {
  try {
    const roundNumber = Number(req.params.round);
    const { playerIds } = req.body || {};
    if (!Array.isArray(playerIds)) {
      return res.status(400).json({ error: 'playerIds phải là mảng' });
    }

    const ranking = await adminService.updateHistoricalRanking(
      String(req.params.id),
      roundNumber,
      playerIds,
      'ADMIN'
    );
    return res.json({ success: true, ranking });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// PlayerProfile registry: alias & claim management
adminRouter.get('/profiles', async (req, res) => {
  try {
    try {
      await ensureProfilesForRankings(await mongoStore.getAllFinishedRankings());
    } catch (profileError) {
      console.error('Failed to sync profiles from rankings:', profileError);
    }

    const search = String(req.query.search || '').trim();
    const profiles = search
      ? await profileRepository.search(search, 500)
      : await profileRepository.findAll();
    return res.json({
      profiles: profiles.filter((p) => p.claimStatus !== 'MERGED').map(toProfileView),
    });
  } catch (err: any) {
    return sendProfileError(res, err);
  }
});

adminRouter.post('/profiles/:id/aliases', async (req, res) => {
  try {
    const profile = await addAlias(req.params.id, String(req.body?.alias || ''));
    return res.json({ profile: toProfileView(profile) });
  } catch (err: any) {
    return sendProfileError(res, err);
  }
});

adminRouter.post('/profiles/:id/aliases/remove', async (req, res) => {
  try {
    const profile = await removeAlias(req.params.id, String(req.body?.alias || ''));
    return res.json({ profile: toProfileView(profile) });
  } catch (err: any) {
    return sendProfileError(res, err);
  }
});

adminRouter.post('/profiles/merge', async (req, res) => {
  try {
    const { sourceId, targetId } = req.body || {};
    const result = await mergeProfiles(String(sourceId || ''), String(targetId || ''));
    return res.json({
      success: true,
      source: toProfileView(result.source),
      target: toProfileView(result.target),
    });
  } catch (err: any) {
    return sendProfileError(res, err);
  }
});

adminRouter.post('/profiles/:id/unclaim', async (req, res) => {
  try {
    const profile = await adminUnclaimProfile(req.params.id);
    return res.json({ profile: toProfileView(profile) });
  } catch (err: any) {
    return sendProfileError(res, err);
  }
});
