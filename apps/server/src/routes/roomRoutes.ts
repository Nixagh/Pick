import { Router } from 'express';
import { RoomService } from '../services/roomService';
import { RoomStore } from '../store/roomStore';
import { mongoStore } from '../store/mongoStore';
import { AdminService } from '../services/adminService';
import { requireAdmin } from '../middleware/adminAuth';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { validateDto } from '../dtos/validation';
import { RoomConfigPatchSchema } from '../dtos/room';
import { normalizePlayerName } from '../utils/playerName';

export const roomRouter = Router();
const roomService = new RoomService();
const roomStore = RoomStore.getInstance();
const adminService = new AdminService();

// Create new room (bắt buộc đăng nhập, danh tính lấy từ tài khoản)
roomRouter.post('/', requireAuth, (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const { config } = req.body || {};
    const validatedConfig = config === undefined ? undefined : validateDto(RoomConfigPatchSchema, config);

    const { room, hostPlayer, hostToken } = roomService.createRoom(
      {
        id: user.id,
        displayName: user.displayName,
        score: user.score,
        avatarUrl: user.avatarUrl,
      },
      validatedConfig
    );
    return res.status(201).json({ code: room.code, room, hostPlayer, playerToken: hostToken });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// Get finished match history list with server-side pagination
roomRouter.get('/history', async (req, res) => {
  try {
    const rawPage = Number.parseInt(req.query.page as string, 10);
    const rawLimit = Number.parseInt(req.query.limit as string, 10);
    const usePagination = Number.isFinite(rawPage) && Number.isFinite(rawLimit);
    const page = usePagination ? Math.min(Math.max(1, rawPage), 10_000) : 1;
    const limit = usePagination ? Math.min(100, Math.max(1, rawLimit)) : 0;

    let rooms: any[];
    let total: number;

    if (usePagination) {
      const result = await mongoStore.getFinishedRoomsPaginated(page, limit);
      rooms = result.rooms;
      total = result.total;
    } else {
      rooms = await mongoStore.getAllFinishedRooms();
      total = rooms.length;
    }

    const formatted = rooms.map((r) => {
      const teamList = r.teams ? Object.values(r.teams) as any[] : [];
      const ranking = r.matchSummary?.ranking;
      const rankingTeamResults: any[] = Array.isArray(ranking?.teamResults) ? ranking.teamResults : [];
      return {
        id: r._id || r.code,
        code: r.code,
        hostDisplayName: r.hostDisplayName,
        finishedAt: r.matchSummary?.finishedAt || Date.now(),
        scoreDiff: r.matchSummary?.scoreDiff ?? 0,
        balanceTier: r.matchSummary?.balanceTier || 'BALANCED',
        team1Name: teamList.find((t: any) => t.teamIndex === 1)?.name || r.config?.team1Name || 'Team 1',
        team2Name: teamList.find((t: any) => t.teamIndex === 2)?.name || r.config?.team2Name || 'Team 2',
        totalPlayers: r.allPlayers?.length || 0,
        clanResults: r.matchSummary?.clanResults || [],
        winningTeamId: r.matchSummary?.winningTeamId || null,
        betCount: r.bets?.length || 0,
        betsLocked: !!r.betsLocked,
        ranking: ranking
          ? {
              finalized: !!ranking.finalizedAt,
              winner: ranking.winningTeamId || null,
              lockedMatches: Array.isArray(ranking.matches)
                ? ranking.matches.filter((m: any) => m.status === 'LOCKED').length
                : 0,
              team1Points:
                rankingTeamResults.find((t) => t.teamId === 'team_1')?.totalPoints ?? null,
              team2Points:
                rankingTeamResults.find((t) => t.teamId === 'team_2')?.totalPoints ?? null,
            }
          : null,
      };
    });

    return res.json({
      rooms: formatted,
      total,
      page: page || 1,
      totalPages: limit ? Math.ceil(total / limit) : 1,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Get finished match details by id or code
roomRouter.get('/history/:roomId', async (req, res) => {
  try {
    const room = await mongoStore.getFinishedRoomById(req.params.roomId);
    if (!room) {
      return res.status(404).json({ error: 'Không tìm thấy lịch sử trận đấu' });
    }
    return res.json({ room });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Delete finished match from history
roomRouter.delete('/history/:roomId', requireAdmin, async (req, res) => {
  try {
    const success = await mongoStore.deleteFinishedRoomById(String(req.params.roomId));
    if (!success) {
      return res.status(404).json({ error: 'Không tìm thấy trận đấu để xóa' });
    }
    return res.json({ success: true, message: 'Đã xóa trận đấu thành công' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Update match result (win/loss/draw)
roomRouter.patch('/history/:roomId/result', requireAdmin, async (req, res) => {
  try {
    const { winningTeamId } = req.body;
    // winningTeamId can be 'team_1', 'team_2', 'DRAW', or null
    const success = await mongoStore.updateMatchResult(String(req.params.roomId), winningTeamId);
    if (!success) {
      return res.status(404).json({ error: 'Không tìm thấy trận đấu' });
    }
    return res.json({ success: true, winningTeamId });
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
roomRouter.post('/:code/sync-excel', requireAdmin, async (req, res) => {
  try {
    const code = String(req.params.code);
    const { excelUrl, playerNames } = req.body;
    
    if (!excelUrl) {
      return res.status(400).json({ error: 'Missing excelUrl' });
    }
    
    if (
      !playerNames ||
      !Array.isArray(playerNames) ||
      playerNames.length === 0 ||
      !playerNames.every((name) => typeof name === 'string' && name.trim())
    ) {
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
      const targetName = normalizePlayerName(excelName);

      // Find exact match in room
      const roomPlayer = room.allPlayers.find(p => normalizePlayerName(p.displayName) === targetName);
      
      if (roomPlayer && roomPlayer.userId) {
        // Find score in Excel
        const excelItem = excelData.find(e => normalizePlayerName(e.name) === targetName);
        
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