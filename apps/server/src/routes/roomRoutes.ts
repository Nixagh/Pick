import { Router } from 'express';
import { RoomService } from '../services/roomService';
import { RoomStore } from '../store/roomStore';
import { mongoStore } from '../store/mongoStore';
import { requireAdmin } from '../middleware/adminAuth';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { validateDto } from '../dtos/validation';
import { RoomConfigPatchSchema } from '../dtos/room';
import { syncMmrForPlayers } from '../services/leaderboard';
import { invalidateLeaderboardSourceCache } from '../services/leaderboard/sourceCache';
import { emitDataChanged } from '../services/dataEvents';
import { UserRepository } from '../repositories/UserRepository';
import { applyCurrentHistoryProfiles, collectHistoryProfileIds } from '../services/historyProfiles';
import { seasonService } from '../services/seasons/seasonService';
import { HttpError } from '../utils/httpError';

export const roomRouter = Router();
const roomService = new RoomService();
const roomStore = RoomStore.getInstance();
const userRepository = new UserRepository();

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
        gameId: user.gameId,
        cosmetics: user.cosmetics,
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
    const scope = await seasonService.resolveScope(req.query.season);

    let rooms: any[];
    let total: number;

    if (usePagination) {
      const result = await mongoStore.getFinishedRoomsPaginated(page, limit, scope.range);
      rooms = result.rooms;
      total = result.total;
    } else {
      rooms = await mongoStore.getAllFinishedRooms(scope.range);
      total = rooms.length;
    }

    const profiles = await userRepository.findProfilesByIds(
      rooms.map((room) => String(room.hostId || ''))
    );
    const currentNameByUserId = new Map(profiles.map((profile) => [profile.id, profile.displayName]));

    const formatted = rooms.map((r) => {
      const teamList = r.teams ? Object.values(r.teams) as any[] : [];
      const teams = [...teamList]
        .filter((team: any) => !!team?.id)
        .sort((a: any, b: any) => (a.teamIndex || 0) - (b.teamIndex || 0))
        .map((team: any) => ({
          id: team.id,
          name: team.name,
          teamIndex: team.teamIndex,
          score: team.totalScore ?? 0,
          color: r.config?.teamColors?.[(team.teamIndex || 1) - 1],
        }));
      const ranking = r.matchSummary?.ranking;
      const rankingTeamResults: any[] = Array.isArray(ranking?.teamResults) ? ranking.teamResults : [];
      return {
        id: r._id || r.code,
        code: r.code,
        hostDisplayName: currentNameByUserId.get(String(r.hostId || '')) || r.hostDisplayName,
        finishedAt: r.matchSummary?.finishedAt || Date.now(),
        scoreDiff: r.matchSummary?.scoreDiff ?? 0,
        balanceTier: r.matchSummary?.balanceTier || 'BALANCED',
        teams,
        team1Name: teams[0]?.name || r.config?.team1Name || 'Team 1',
        team2Name: teams[1]?.name || r.config?.team2Name || 'Team 2',
        totalPlayers: r.allPlayers?.length || 0,
        clanResults: r.matchSummary?.clanResults || [],
        winningTeamId: r.matchSummary?.winningTeamId || null,
        betCount: r.bets?.length || 0,
        betsLocked: !!r.betsLocked,
        hasPoster: !!r.posterUrl,
        posterThumbUrl: r.posterThumbUrl || null,
        ranking: ranking
          ? {
              finalized: !!ranking.finalizedAt,
              winner: ranking.winningTeamId || null,
              lockedMatches: Array.isArray(ranking.matches)
                ? ranking.matches.filter((m: any) => m.status === 'LOCKED').length
                : 0,
              // pvpId theo từng đợt (1..3) để mở Round statistics từ lịch sử.
              pvpIds: [1, 2, 3].map((roundNumber) => {
                const match = Array.isArray(ranking.matches)
                  ? ranking.matches.find((m: any) => m?.roundNumber === roundNumber)
                  : null;
                return typeof match?.pvpId === 'string' && match.pvpId ? match.pvpId : null;
              }),
              team1Points:
                rankingTeamResults.find((t) => t.teamId === 'team_1')?.totalPoints ?? null,
              team2Points:
                rankingTeamResults.find((t) => t.teamId === 'team_2')?.totalPoints ?? null,
              teamPoints: rankingTeamResults.map((t) => ({
                teamId: t.teamId,
                teamName: t.teamName,
                totalPoints: t.totalPoints,
                rank: t.rank,
              })),
            }
          : null,
      };
    });

    return res.json({
      rooms: formatted,
      total,
      page: page || 1,
      totalPages: limit ? Math.ceil(total / limit) : 1,
      season: scope.season,
      seasonAll: scope.season === null,
    });
  } catch (err: any) {
    const status = err instanceof HttpError ? err.statusCode : 500;
    return res.status(status).json({ error: err.message });
  }
});

// Ô chọn trận của bảng chia tiền: bản nhẹ chỉ mã, thời điểm chốt và tên đội.
// Phải đăng ký trước `/history/:roomId` nếu không "summary" bị hiểu nhầm thành id trận.
roomRouter.get('/history/summary', async (req, res) => {
  try {
    const rawLimit = Number.parseInt(req.query.limit as string, 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 100;
    const scope = await seasonService.resolveScope(req.query.season);
    return res.json({
      rooms: await mongoStore.getFinishedRoomSummaries(limit, scope.range),
      season: scope.season,
      seasonAll: scope.season === null,
    });
  } catch (err: any) {
    const status = err instanceof HttpError ? err.statusCode : 500;
    return res.status(status).json({ error: err.message });
  }
});

// Poster nền phòng: phòng đang sống đọc từ RAM, phòng đã kết thúc fallback Mongo.
// Ảnh tách khỏi ROOM_STATE_UPDATE để mỗi gói tin realtime không mang theo base64.
roomRouter.get('/:code/poster', async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase();
    const live = roomService.getPoster(code);
    if (live) return res.json(live);

    const finished = await mongoStore.getFinishedRoomById(code);
    if (finished?.posterUrl) {
      return res.json({
        posterUrl: finished.posterUrl,
        posterThumbUrl: finished.posterThumbUrl,
        posterVersion: finished.posterVersion,
      });
    }
    return res.status(404).json({ error: 'Phòng không có poster' });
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
    const profiles = await userRepository.findProfilesByIds(collectHistoryProfileIds(room));
    return res.json({ room: applyCurrentHistoryProfiles(room, profiles) });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Delete finished match from history
roomRouter.delete('/history/:roomId', requireAdmin, async (req, res) => {
  try {
    const roomId = String(req.params.roomId);
    // Xóa trận làm thay đổi cửa sổ 5 trận gần nhất nên phải tính lại MMR của người tham gia.
    const room = await mongoStore.getFinishedRoomById(roomId);
    const userIds: string[] = ((room?.matchSummary?.teams as any[]) || []).flatMap((team) =>
      (team?.players || []).map((player: any) => String(player?.userId || ''))
    );

    const success = await mongoStore.deleteFinishedRoomById(roomId);
    if (!success) {
      return res.status(404).json({ error: 'Không tìm thấy trận đấu để xóa' });
    }
    try {
      await syncMmrForPlayers(userIds);
    } catch (err) {
      console.error('Không đồng bộ được MMR sau khi xóa trận:', err);
    }
    invalidateLeaderboardSourceCache();
    emitDataChanged(['leaderboard', 'history', 'account']);
    return res.json({ success: true, message: 'Đã xóa trận đấu thành công' });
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

