import { Router } from 'express';
import { AdminService } from '../services/adminService';
import { RoomService } from '../services/roomService';
import { spinConfigService } from '../services/spinConfigService';
import { requireAdmin } from '../middleware/adminAuth';
import { HttpError } from '../utils/httpError';
import { normalizeGameId } from '../utils/gameId';
import { adminBgmRouter } from './adminBgmRoutes';
import { adminBadgeRouter } from './adminBadgeRoutes';
import { adminCosmeticRouter } from './adminCosmeticRoutes';
import { adminPaymentSheetRouter } from './adminPaymentSheetRoutes';
import { validateDto, ValidationError } from '../dtos/validation';
import { OfflineMatchSchema } from '../dtos/offlineMatch';
import { RoomPresetInputSchema } from '../dtos/roomPreset';
import { roomPresetService } from '../services/roomPresetService';
import { seasonService } from '../services/seasons/seasonService';
import { emitDataChanged } from '../services/dataEvents';

export const adminRouter = Router();
const adminService = new AdminService();
const roomService = new RoomService();

const parseManualRanking = (body: any): { wins: number; losses: number; draws: number; points: number[] } => {
  const readCount = (raw: unknown, label: string): number => {
    const value = raw === undefined || raw === null || raw === '' ? 0 : Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 100000) {
      throw new Error(`${label} phải là số nguyên từ 0 đến 100000`);
    }
    return value;
  };

  const wins = readCount(body?.wins, 'Số trận thắng');
  const losses = readCount(body?.losses, 'Số trận thua');
  const draws = readCount(body?.draws, 'Số trận hòa');

  const rawPoints = Array.isArray(body?.points) ? body.points : [];
  if (rawPoints.length > 5) {
    throw new Error('Chỉ nhập tối đa 5 trận gần nhất');
  }
  const points = rawPoints.map((raw: unknown) => {
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 1000) {
      throw new Error('Điểm mỗi trận phải là số nguyên từ 0 đến 1000');
    }
    return value;
  });

  return { wins, losses, draws, points };
};

adminRouter.use(requireAdmin);
adminRouter.use('/bgm', adminBgmRouter);
adminRouter.use('/badges', adminBadgeRouter);
adminRouter.use('/cosmetics', adminCosmeticRouter);
adminRouter.use('/payment-sheets', adminPaymentSheetRouter);

// List accounts with server-side pagination
adminRouter.get('/users', async (req, res) => {
  try {
    const page = Math.max(1, Math.min(Number.parseInt(String(req.query.page ?? '1'), 10) || 1, 10_000));
    const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit ?? '10'), 10) || 10, 1), 100);
    const search = String(req.query.search || '').slice(0, 100);

    const { users, total } = await adminService.getUsersPaginated(page, limit, search);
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

// Update user score and/or GameId
adminRouter.patch('/users/:id', async (req, res) => {
  try {
    const { score, gameId } = req.body || {};
    if (score === undefined && gameId === undefined) {
      return res.status(400).json({ error: 'Cần nhập điểm hoặc Game ID để cập nhật' });
    }
    if (score !== undefined && (typeof score !== 'number' || score < 0 || score > 30)) {
      return res.status(400).json({ error: 'Điểm phải là số từ 0 đến 30' });
    }
    if (gameId !== undefined && typeof gameId !== 'string') {
      return res.status(400).json({ error: 'Game ID không hợp lệ' });
    }

    const normalizedGameId = gameId !== undefined ? normalizeGameId(gameId) : undefined;
    const user = await adminService.updateUser(req.params.id, {
      ...(score !== undefined ? { score } : {}),
      ...(normalizedGameId !== undefined ? { gameId: normalizedGameId } : {}),
    });
    if (!user) {
      return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    }
    return res.json({ success: true, user });
  } catch (err: any) {
    const status = err instanceof HttpError ? err.statusCode : 500;
    return res.status(status).json({
      error: err.message,
      ...(err?.code ? { code: err.code } : {}),
    });
  }
});

// Điểm xếp hạng nhập tay (W/L/D + điểm các trận gần nhất) cho tài khoản
adminRouter.put('/users/:id/manual-ranking', async (req, res) => {
  try {
    const payload = parseManualRanking(req.body);
    const user = await adminService.updateManualRanking(String(req.params.id), payload);
    if (!user) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản người chơi' });
    }
    return res.json({ success: true, user });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

adminRouter.delete('/users/:id/manual-ranking', async (req, res) => {
  try {
    const user = await adminService.clearManualRanking(String(req.params.id));
    if (!user) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản người chơi' });
    }
    return res.json({ success: true, user });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// Get Spin V2 Config
adminRouter.get('/spin-config', async (_req, res) => {
  try {
    return res.json({ config: spinConfigService.get() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Update Spin V2 Config
adminRouter.post('/spin-config', async (req, res) => {
  try {
    const config = spinConfigService.update(req.body);
    await spinConfigService.persist();
    // Đổi cửa sổ tính tier thì bảng xếp hạng và tier trong phòng phải tính lại theo cấu hình mới.
    emitDataChanged(['leaderboard', 'account']);
    return res.json({ success: true, config });
  } catch (err: any) {
    const isValidationError =
      /không hợp lệ|Xác suất|Tổng xác suất|phải bằng 100|phải từ 0 đến 100|Hạng thắng kèo|Hệ số chấp|Chính sách đồng điểm|chia tiền|mức %|Cách tính tiền|Cách xử lý phần bet thua/.test(err.message || '');
    return res.status(isValidationError ? 400 : 500).json({ error: err.message });
  }
});

// Mở mùa mới thủ công: đóng mùa đang mở tại bây giờ và mở mùa kế tiếp.
adminRouter.post('/seasons/open', async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : undefined;
    const actor = String((req as any).authUser?.id || 'admin');
    const result = await seasonService.openNewSeason(name, actor);
    emitDataChanged(['leaderboard', 'account']);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// ----- Preset cấu hình phòng -----
adminRouter.get('/room-presets', async (_req, res) => {
  try {
    return res.json({ presets: await roomPresetService.list() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Chụp toàn bộ cấu hình phòng đang sống để admin lưu thành preset
adminRouter.get('/room-presets/config-from-room/:code', async (req, res) => {
  try {
    const room = roomService.getRoom(req.params.code);
    if (!room) {
      return res.status(404).json({ error: 'Phòng không còn trong bộ nhớ (có thể đã quá 6 giờ)' });
    }
    return res.json(roomPresetService.snapshotFromRoom(room));
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

adminRouter.post('/room-presets', async (req, res) => {
  try {
    const input = validateDto(RoomPresetInputSchema, req.body);
    const preset = await roomPresetService.create(input);
    return res.status(201).json({ success: true, preset });
  } catch (err: any) {
    const status = err instanceof ValidationError || /không hợp lệ|không được lớn hơn/.test(err.message || '') ? 400 : 500;
    return res.status(status).json({ error: err.message });
  }
});

adminRouter.put('/room-presets/:id', async (req, res) => {
  try {
    const input = validateDto(RoomPresetInputSchema, req.body);
    const preset = await roomPresetService.update(req.params.id, input);
    if (!preset) {
      return res.status(404).json({ error: 'Không tìm thấy preset để sửa' });
    }
    return res.json({ success: true, preset });
  } catch (err: any) {
    const status = err instanceof ValidationError || /không hợp lệ|không được lớn hơn/.test(err.message || '') ? 400 : 500;
    return res.status(status).json({ error: err.message });
  }
});

adminRouter.delete('/room-presets', async (_req, res) => {
  try {
    const count = await roomPresetService.deleteAll();
    return res.json({ success: true, count });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

adminRouter.delete('/room-presets/:id', async (req, res) => {
  try {
    const success = await roomPresetService.delete(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Không tìm thấy preset để xóa' });
    }
    return res.json({ success: true });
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

// Admin thu hồi host tạm thời khi người giữ quyền không còn thao tác hoặc bị lạm dụng
adminRouter.post('/rooms/:code/temp-host/revoke', async (req, res) => {
  try {
    const roomCode = req.params.code.toUpperCase().trim();

    const room = roomService.getRoom(roomCode);
    if (!room) {
      return res.status(404).json({ error: 'Phòng không còn trong bộ nhớ (có thể đã quá 6 giờ)' });
    }

    const updatedRoom = roomService.releaseTempHost(roomCode);
    const io = req.app.get('io');
    if (io) io.to(roomCode).emit('ROOM_STATE_UPDATE', { state: updatedRoom });

    return res.json({ success: true, room: updatedRoom });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// Admin nhập tay một trận offline đã chơi xong (chia đội + kết quả 3 đợt bắt buộc, kèo/Tộc Hệ tùy chọn)
adminRouter.post('/history/offline', async (req, res) => {
  try {
    const payload = validateDto(OfflineMatchSchema, req.body);
    const { room, code } = await adminService.createOfflineMatch(payload);
    return res.status(201).json({ success: true, code, room });
  } catch (err: any) {
    const status = err instanceof ValidationError ? 400 : err?.statusCode || 400;
    return res.status(status).json({ error: err.message });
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
    const hasPvpId = Object.prototype.hasOwnProperty.call(req.body || {}, 'pvpId');
    const options = hasPvpId ? { pvpId: req.body.pvpId == null ? null : String(req.body.pvpId) } : {};

    const ranking = await adminService.updateHistoricalRanking(
      String(req.params.id),
      roundNumber,
      playerIds,
      'ADMIN',
      options
    );
    return res.json({ success: true, ranking });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// Admin tuyên bố lại đội thắng kèo của một trận đã chốt; kéo theo huy hiệu và token thắng kèo
adminRouter.put('/history/:id/bet-override', async (req, res) => {
  try {
    const result = await adminService.setHistoricalBetOverride(
      String(req.params.id),
      req.body || {},
      'ADMIN'
    );
    return res.json({
      success: true,
      ranking: result.ranking,
      override: result.override,
      rewards: result.rewards,
    });
  } catch (err: any) {
    const status = err instanceof HttpError ? err.statusCode : 400;
    return res.status(status).json({ error: err.message });
  }
});

