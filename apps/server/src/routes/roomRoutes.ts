import { Router } from 'express';
import { RoomService } from '../services/roomService';
import { RoomStore } from '../store/roomStore';
import { mongoStore } from '../store/mongoStore';
import { AdminService } from '../services/adminService';

export const roomRouter = Router();
const roomService = new RoomService();
const roomStore = RoomStore.getInstance();
const adminService = new AdminService();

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

// Sync Excel for specific players in a room (Host only)
roomRouter.post('/:code/sync-excel', async (req, res) => {
  try {
    const { code } = req.params;
    const { excelUrl, playerNames } = req.body;
    
    if (!excelUrl) {
      return res.status(400).json({ error: 'Missing excelUrl' });
    }
    
    if (!playerNames || !Array.isArray(playerNames) || playerNames.length === 0) {
      return res.status(400).json({ error: 'Missing or invalid playerNames array' });
    }
    
    // Verify room exists
    const room = roomService.getRoom(code);
    if (!room) {
      return res.status(404).json({ error: 'Phòng không tồn tại' });
    }
    
    // Process each name from playerNames
    const processed: string[] = [];
    const updated: string[] = [];
    const notFoundNames: string[] = [];
    
    // Fetch and parse Excel once
    const excelData = await adminService.getSharePointFetcher().fetchAndParseExcel(excelUrl);
    
    for (const excelName of playerNames) {
      processed.push(excelName);
      
      // Find exact match in room
      const roomPlayer = room.allPlayers.find(p => 
        p.displayName.toLowerCase() === excelName.toLowerCase().trim()
      );
      
      if (roomPlayer && roomPlayer.userId) {
        // Find score in Excel
        const excelItem = excelData.find(e => e.name.toLowerCase() === excelName.toLowerCase());
        
        if (excelItem && typeof excelItem.score === 'number') {
          // Update user score
          await adminService.updateUserScore(roomPlayer.userId!, excelItem.score);
          updated.push(excelName);
        } else {
          notFoundNames.push(excelName);
        }
      } else {
        notFoundNames.push(excelName);
      }
    }
    
    return res.json({
      success: true,
      processed: processed.length,
      updated: updated.length,
      notFound: notFoundNames.length,
      notFoundNames,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});