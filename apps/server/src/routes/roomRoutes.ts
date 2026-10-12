import { Router } from 'express';
import { RoomService } from '../services/roomService';
import { RoomStore } from '../store/roomStore';
import { mongoStore } from '../store/mongoStore';

export const roomRouter = Router();
const roomService = new RoomService();
const roomStore = RoomStore.getInstance();

// Update user profile (can be called from anywhere, not just in room)
roomRouter.post('/profile', async (req, res) => {
  try {
    const { userId, displayName, score, avatarUrl } = req.body;
    
    if (!userId || !displayName) {
      return res.status(400).json({ error: 'Thiếu thông tin user' });
    }

    const updatedUser = await mongoStore.saveUser(
      userId,
      displayName,
      typeof score === 'number' ? score : 15,
      avatarUrl
    );

    return res.status(200).json({ success: true, user: updatedUser });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Create new room
roomRouter.post('/', (req, res) => {
  try {
    const { hostDisplayName, hostScore, config } = req.body;
    if (!hostDisplayName || typeof hostDisplayName !== 'string') {
      return res.status(400).json({ error: 'Tên host không hợp lệ' });
    }

    const numericScore = typeof hostScore === 'number' ? hostScore : parseFloat(hostScore);
    const { room, hostPlayer } = roomService.createRoom(
      hostDisplayName.trim(),
      !isNaN(numericScore) ? numericScore : undefined,
      config
    );
    return res.status(201).json({ code: room.code, room, hostPlayer });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Get room by code
roomRouter.get('/:code', (req, res) => {
  const { code } = req.params;
  const room = roomService.getRoom(code);
  if (!room) {
    return res.status(404).json({ error: 'Phòng không tồn tại' });
  }
  return res.json({ room });
});

// Get active rooms list
roomRouter.get('/', (_req, res) => {
  const rooms = roomStore.getAllRooms().map((r) => ({
    code: r.code,
    hostDisplayName: r.hostDisplayName,
    status: r.status,
    playerCount: r.allPlayers.length,
    maxPlayers: r.config.maxPlayers,
  }));
  return res.json({ rooms });
});