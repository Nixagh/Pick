import {
  calculateMatchBalance,
  CaptainInfo,
  DEFAULT_ROOM_CONFIG,
  Player,
  resolveNextTurn,
  RoomConfig,
  RoomState,
  Team,
  SpinResult,
} from '@banpick/shared';
import { v4 as uuidv4 } from 'uuid';
import { mongoStore } from '../store/mongoStore';
import { RoomStore } from '../store/roomStore';
import { TimerManager } from './timerManager';
import { spinEngineService } from './spinEngineService';

const MAX_AVATAR_DATA_URL_LENGTH = 200_000;

function validateAvatarUrl(avatarUrl: string): string {
  if (avatarUrl === '') return avatarUrl;
  if (
    avatarUrl.length > MAX_AVATAR_DATA_URL_LENGTH ||
    !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(avatarUrl)
  ) {
    throw new Error('Ảnh đại diện không hợp lệ hoặc vượt quá dung lượng cho phép');
  }
  return avatarUrl;
}

export class RoomService {
  private roomStore = RoomStore.getInstance();

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    do {
      result = '';
      for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
      }
    } while (this.roomStore.getRoom(result));
    return result;
  }

  public createRoom(
    hostDisplayName: string,
    hostScore?: number,
    configOverrides?: Partial<RoomConfig>
  ): { room: RoomState; hostPlayer: Player; hostToken: string } {
    const code = this.generateRoomCode();
    const hostPlayerId = uuidv4();
    const hostToken = uuidv4();
    this.roomStore.setPlayerToken(hostPlayerId, hostToken);

    const hostPlayer: Player = {
      id: hostPlayerId,
      displayName: hostDisplayName,
      score: typeof hostScore === 'number' && !isNaN(hostScore) ? hostScore : 15,
      isManual: false,
      status: 'IN_WAITING',
    };

    const config: RoomConfig = {
      ...DEFAULT_ROOM_CONFIG,
      ...configOverrides,
      teamColors: configOverrides?.teamColors || ['blue', 'red'],
    };

    const room: RoomState = {
      code,
      hostId: hostPlayerId,
      hostDisplayName,
      status: 'WAITING',
      config,
      allPlayers: [hostPlayer],
      spinResultPlayerIds: [],
      availablePlayerIds: [],
      captains: [],
      teams: {},
      draftState: null,
      matchSummary: null,
      serverTimeMs: Date.now(),
    };

    this.roomStore.saveRoom(room);
    return { room, hostPlayer, hostToken };
  }

  public getRoom(roomCode: string): RoomState | undefined {
    return this.roomStore.getRoom(roomCode);
  }

  public async joinRoom(
    roomCode: string,
    displayName: string,
    socketId: string,
    score?: number,
    userId?: string,
    avatarUrl?: string,
    sessionToken?: string
  ): Promise<{ room: RoomState; player: Player; playerToken: string }> {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) {
      throw new Error('Phòng không tồn tại');
    }
    const safeAvatarUrl = avatarUrl ? validateAvatarUrl(avatarUrl) : undefined;

    const existingPlayer = room.allPlayers.find(
      (p) =>
        (userId && (p.id === userId || p.userId === userId)) ||
        p.displayName.toLowerCase() === displayName.toLowerCase()
    );

    if (existingPlayer) {
      const expectedToken = this.roomStore.getPlayerToken(existingPlayer.id);
      const isAuthenticated = !!sessionToken && !!expectedToken && sessionToken === expectedToken;

      if (isAuthenticated) {
        existingPlayer.socketId = socketId;
        if (typeof score === 'number' && !isNaN(score) && room.status === 'WAITING') existingPlayer.score = score;
        if (safeAvatarUrl) existingPlayer.avatarUrl = safeAvatarUrl;
        this.roomStore.saveRoom(room);
        return { room, player: existingPlayer, playerToken: expectedToken! };
      }

      // Người lạ không được mạo danh người đã có trong phòng
      if (room.status !== 'FINISHED') {
        throw new Error('Tên hiển thị này đã được sử dụng trong phòng. Hãy chọn tên khác hoặc vào lại bằng đúng phiên trước.');
      }
      // Phòng đã kết thúc: cho phép xem với tư cách khán giả tạm thời
    }

    if (room.status === 'FINISHED') {
      return {
        room,
        player: {
          id: uuidv4(),
          userId,
          displayName,
          avatarUrl: safeAvatarUrl,
          score: typeof score === 'number' && !isNaN(score) ? score : 15,
          isManual: false,
          status: 'BENCH',
          socketId,
        },
        playerToken: '',
      };
    }

    if (room.status !== 'WAITING') {
      throw new Error('Phòng đấu đã bắt đầu, không thể tham gia thêm người chơi mới');
    }

    const player: Player = {
      id: uuidv4(),
      userId,
      displayName,
      avatarUrl: safeAvatarUrl,
      score: typeof score === 'number' && !isNaN(score) ? score : 15,
      isManual: false,
      status: 'IN_WAITING',
      socketId,
    };
    const playerToken = uuidv4();
    room.allPlayers.push(player);
    this.roomStore.setPlayerToken(player.id, playerToken);

    // Save user profile to MongoDB if userId exists
    if (userId) {
      try {
        await mongoStore.saveUser(userId, displayName, typeof score === 'number' ? score : 15, safeAvatarUrl);
      } catch (err) {
        console.error('Failed to save user profile:', err);
      }
    }

    this.roomStore.saveRoom(room);
    return { room, player, playerToken };
  }

  public updatePlayerProfile(
    roomCode: string,
    socketId: string,
    targetPlayerId: string,
    updates: { score?: number; avatarUrl?: string; displayName?: string; surePick?: boolean }
  ): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');

    // Find the target player
    const target = room.allPlayers.find((player) => player.id === targetPlayerId);
    if (!target) throw new Error('Không tìm thấy người chơi');

    // Find the requester by socketId
    const requester = room.allPlayers.find((player) => player.id === socketId || player.socketId === socketId);
    if (!requester) throw new Error('Không tìm thấy người chơi');

    // Only allow updates if requester is host OR is updating own profile
    const isHost = requester.id === room.hostId;
    const isSelfUpdate = requester.id === targetPlayerId;
    
    if (!isHost && !isSelfUpdate) {
      throw new Error('Bạn chỉ được cập nhật hồ sơ của chính mình hoặc phải là Host');
    }

    // surePick only allowed for HOST
    if (updates.surePick !== undefined) {
      if (!isHost) {
        throw new Error('Chỉ có Host mới được cập nhật Sure Pick');
      }
      if (room.status !== 'WAITING') {
        throw new Error('Chỉ có thể cập nhật Sure Pick khi phòng đang chờ');
      }
      target.isSurePick = updates.surePick;
    }

    if (updates.score !== undefined) {
      if (room.status !== 'WAITING') {
        throw new Error('Chỉ có thể sửa điểm khi phòng đang chờ');
      }
      if (!Number.isFinite(updates.score) || updates.score < 0 || updates.score > 30) {
        throw new Error('Điểm phải nằm trong khoảng từ 0 đến 30');
      }
      target.score = updates.score;
    }

    if (updates.avatarUrl !== undefined) {
      target.avatarUrl = validateAvatarUrl(updates.avatarUrl);
    }

    if (updates.displayName !== undefined) {
      const trimmedName = updates.displayName.trim().slice(0, 30);
      if (trimmedName) {
        target.displayName = trimmedName;
        if (room.hostId === target.id) {
          room.hostDisplayName = trimmedName;
        }
      }
    }

    if (updates.score === undefined && updates.avatarUrl === undefined && updates.displayName === undefined && updates.surePick === undefined) {
      throw new Error('Không có thông tin nào để cập nhật');
    }

    room.captains = room.captains.map((captain) =>
      captain.playerId === target.id
        ? { ...captain, displayName: target.displayName, score: target.score, avatarUrl: target.avatarUrl }
        : captain
    );

    const syncPlayerSnapshot = (player: Player) => {
      if (player.id === target.id) {
        player.displayName = target.displayName;
        player.score = target.score;
        player.avatarUrl = target.avatarUrl;
      }
    };
    (Object.values(room.teams) as Team[]).forEach((team) => team.players.forEach(syncPlayerSnapshot));
    room.matchSummary?.teams.forEach((team) => team.players.forEach(syncPlayerSnapshot));

    this.roomStore.saveRoom(room);
    return room;
  }

  public addManualPlayer(
    roomCode: string,
    hostPlayerId: string,
    displayName: string,
    score: number
  ): { room: RoomState; player: Player } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền thêm người chơi');
    if (room.status !== 'WAITING') throw new Error('Không thể thêm người chơi khi phòng đã bắt đầu');

    const newPlayer: Player = {
      id: uuidv4(),
      displayName,
      score: typeof score === 'number' && !isNaN(score) ? score : 15,
      isManual: true,
      status: 'IN_WAITING',
    };

    room.allPlayers.push(newPlayer);
    this.roomStore.saveRoom(room);
    return { room, player: newPlayer };
  }

  public removePlayer(roomCode: string, hostPlayerId: string, playerId: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền xóa người chơi');
    if (room.status !== 'WAITING') throw new Error('Không thể xóa người chơi khi vòng đấu đã bắt đầu');
    if (playerId === room.hostId) throw new Error('Không thể xóa Host khỏi phòng');

    room.allPlayers = room.allPlayers.filter((p) => p.id !== playerId);
    this.roomStore.clearPlayerToken(playerId);
    this.roomStore.saveRoom(room);
    return room;
  }

  public addManualPlayersBulk(
    roomCode: string,
    hostPlayerId: string,
    input: string
  ): { room: RoomState; addedCount: number; players: Player[] } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền thêm người chơi');
    if (room.status !== 'WAITING') throw new Error('Không thể thêm người chơi khi phòng đã bắt đầu');

    const lines = input.split('\n').filter((line) => line.trim() !== '');
    if (lines.length === 0) {
      throw new Error('Không có dữ liệu để nhập');
    }

    if (lines.length > 20) {
      throw new Error('Chỉ được nhập tối đa 20 người chơi một lần');
    }

    const newPlayers: Player[] = [];

    lines.forEach((line) => {
      const trimmed = line.trim();
      const parts = trimmed.split(/\s+/);
      
      if (parts.length >= 1) {
        const displayName = parts[0];
        const scoreStr = parts[1];
        const score = scoreStr && !isNaN(Number(scoreStr)) ? Number(scoreStr) : 15;

        const newPlayer: Player = {
          id: uuidv4(),
          displayName,
          score,
          isManual: true,
          status: 'IN_WAITING',
        };

        newPlayers.push(newPlayer);
        room.allPlayers.push(newPlayer);
      }
    });

    this.roomStore.saveRoom(room);
    return { room, addedCount: newPlayers.length, players: newPlayers };
  }

  public updateConfig(roomCode: string, hostPlayerId: string, partialConfig: Partial<RoomConfig>): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền chỉnh sửa cấu hình');

    // If updating chatConfig only, allow in any room status
    const isOnlyChatConfig = Object.keys(partialConfig).length === 1 && partialConfig.chatConfig !== undefined;
    if (room.status !== 'WAITING' && !isOnlyChatConfig) {
      throw new Error('Không thể đổi cấu hình vòng đấu khi trận đấu đã diễn ra');
    }

    if (partialConfig.chatConfig) {
      room.config.chatConfig = {
        ...room.config.chatConfig,
        ...partialConfig.chatConfig,
      };
    }

    const { chatConfig, ...otherConfig } = partialConfig;
    if (Object.keys(otherConfig).length > 0) {
      room.config = {
        ...room.config,
        ...otherConfig,
      };

      if (otherConfig.team1Name && room.teams['team_1']) {
        room.teams['team_1'].name = otherConfig.team1Name;
      }
      if (otherConfig.team2Name && room.teams['team_2']) {
        room.teams['team_2'].name = otherConfig.team2Name;
      }
    }

    this.roomStore.saveRoom(room);
    return room;
  }

  public async finishClanReroll(
    roomCode: string,
    hostPlayerId: string,
    result: import('@banpick/shared').ClanRollResult | import('@banpick/shared').ClanRollResult[]
  ): Promise<RoomState> {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền cập nhật Clan');

    if (!room.matchSummary) {
      throw new Error('Chưa có thông tin kết thúc trận đấu');
    }

    if (Array.isArray(result)) {
      room.matchSummary.clanResults = result;
    } else {
      if (!room.matchSummary.clanResults) {
        room.matchSummary.clanResults = [];
      }
      room.matchSummary.clanResults.push(result);
    }
    this.roomStore.saveRoom(room);

    try {
      await mongoStore.saveRoomWhenFinished(room);
    } catch (err) {
      console.error('Failed to update finished room with clan results in MongoDB:', err);
    }

    return room;
  }

  public startSpin(
    roomCode: string,
    hostPlayerId: string,
    participantIds?: string[]
  ): { room: RoomState; topPlayers: Player[] } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền kích hoạt quay danh sách');
    if (room.status !== 'WAITING') throw new Error('Chỉ có thể quay số khi phòng đang chờ');

    let candidatePlayers = room.allPlayers;
    if (participantIds && participantIds.length > 0) {
      candidatePlayers = room.allPlayers.filter((p) => participantIds.includes(p.id));
    }

    if (candidatePlayers.length < room.config.numCaptains) {
      throw new Error(`Cần tối thiểu ${room.config.numCaptains} người chơi tham gia quay số để chọn đội trưởng`);
    }

    const maxP = Math.min(room.config.maxPlayers, candidatePlayers.length);
    const surePickPlayers = candidatePlayers.filter((p) => p.isSurePick);
    const otherPlayers = candidatePlayers.filter((p) => !p.isSurePick);

    const shuffledSure = [...surePickPlayers].sort(() => 0.5 - Math.random());
    const shuffledOthers = [...otherPlayers].sort(() => 0.5 - Math.random());

    const topPlayers: Player[] = [];
    // Take sure picks first up to maxP
    for (const p of shuffledSure) {
      if (topPlayers.length < maxP) {
        topPlayers.push(p);
      }
    }
    // Fill the rest with other players
    for (const p of shuffledOthers) {
      if (topPlayers.length < maxP) {
        topPlayers.push(p);
      }
    }

    const topPlayerIds = topPlayers.map((p) => p.id);
    room.allPlayers.forEach((p) => {
      if (topPlayerIds.includes(p.id)) {
        p.status = 'IN_SPIN_RESULT';
      } else {
        p.status = 'BENCH';
      }
    });

    room.spinResultPlayerIds = topPlayerIds;
    room.status = 'SPINNING';

    // If room is using Spin Mode NEW_V2, prepare spinState with event, feints, theme
    if (room.config.spinMode === 'NEW_V2') {
      const event = spinEngineService.rollEvent(room.config.eventProbabilities);
      const allCandidateIds = candidatePlayers.map(p => p.id);
      const feints = topPlayerIds.flatMap((winnerId, index) =>
        spinEngineService.generateFeints(winnerId, allCandidateIds, index),
      );
      const theme = room.config.spinTheme || 'GLOOMY';

      const spinResult: SpinResult = {
        winnerIds: topPlayerIds,
        event,
        feints,
        theme,
      };

      room.spinState = {
        status: 'RUNNING',
        startTimeMs: Date.now(),
        spinResult,
      };
    } else {
      room.spinState = undefined;
    }

    this.roomStore.saveRoom(room);

    return { room, topPlayers };
  }

  public completeSpin(roomCode: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.status !== 'SPINNING') throw new Error('Phòng không trong trạng thái quay số');

    if (room.spinState) {
      room.spinState.status = 'FINISHED';
    }

    if (room.config.captainSelectionMethod === 'HOST_SELECT') {
      room.status = 'CAPTAIN_PICK';
    } else {
      const topPlayers = room.spinResultPlayerIds
        .map((id) => room.allPlayers.find((p) => p.id === id))
        .filter((p): p is Player => !!p);

      if (room.config.captainSelectionMethod === 'RANDOM_SAME_TIER') {
        // Calculate tiers based on scores
        const sortedPlayers = [...topPlayers].sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return a.displayName.localeCompare(b.displayName);
        });

        if (sortedPlayers.length < room.config.numCaptains) {
          throw new Error('Không đủ người chơi để chọn đội trưởng');
        }

        const tier2Count = Math.ceil(topPlayers.length / 2);
        const tier2Players = sortedPlayers.slice(0, tier2Count);

        // Captain đầu tiên bốc ngẫu nhiên trong nhóm điểm cao, các captain còn lại bốc từ phần còn lại
        const firstCaptain = tier2Players[Math.floor(Math.random() * tier2Players.length)];
        const remaining = sortedPlayers.filter((p) => p.id !== firstCaptain.id);
        const captainIds = [firstCaptain.id];
        while (captainIds.length < room.config.numCaptains && remaining.length > 0) {
          const nextIdx = Math.floor(Math.random() * remaining.length);
          captainIds.push(remaining[nextIdx].id);
          remaining.splice(nextIdx, 1);
        }

        this.applyCaptains(room, captainIds);
      } else {
        // Original RANDOM mode
        const shuffled = [...room.spinResultPlayerIds].sort(() => 0.5 - Math.random());
        const captainIds = shuffled.slice(0, room.config.numCaptains);
        this.applyCaptains(room, captainIds);
      }
      
      room.status = 'CAPTAIN_PICK';
    }

    this.roomStore.saveRoom(room);
    return room;
  }

  public setSelectedCaptains(roomCode: string, hostPlayerId: string, captainIds: string[]): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền chọn đội trưởng');
    if (room.status !== 'CAPTAIN_PICK') throw new Error('Chỉ có thể chọn đội trưởng trong giai đoạn chọn đội trưởng');

    room.selectedCaptainIds = captainIds;
    this.roomStore.saveRoom(room);
    return room;
  }

  public assignCaptains(roomCode: string, hostPlayerId: string, captainIds: string[]): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền gán đội trưởng');
    if (room.status !== 'CAPTAIN_PICK') throw new Error('Chỉ có thể gán đội trưởng trong giai đoạn chọn đội trưởng');

    if (captainIds.length !== room.config.numCaptains) {
      throw new Error(`Vui lòng chọn đúng ${room.config.numCaptains} đội trưởng`);
    }

    for (const cId of captainIds) {
      if (!room.spinResultPlayerIds.includes(cId)) {
        throw new Error('Đội trưởng phải thuộc danh sách Top người chơi vừa quay');
      }
    }

    room.selectedCaptainIds = captainIds;
    this.applyCaptains(room, captainIds);
    this.roomStore.saveRoom(room);
    return room;
  }

  public swapCaptains(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền đổi đội');
    if (room.status !== 'CAPTAIN_PICK' && room.status !== 'WAITING') {
      throw new Error('Chỉ có thể đổi đội trước khi bắt đầu Ban/Pick');
    }

    if (room.captains.length >= 2) {
      const captainIds = [room.captains[1].playerId, room.captains[0].playerId];
      room.selectedCaptainIds = captainIds;
      this.applyCaptains(room, captainIds);
    } else if (room.selectedCaptainIds && room.selectedCaptainIds.length >= 2) {
      room.selectedCaptainIds = [room.selectedCaptainIds[1], room.selectedCaptainIds[0]];
    }

    this.roomStore.saveRoom(room);
    return room;
  }

  private applyCaptains(room: RoomState, captainIds: string[]): void {
    const teamsRecord: Record<string, Team> = {};
    const captainsList: CaptainInfo[] = [];

    const team1Color = room.config.teamColors?.[0] || 'blue';
    const team2Color = room.config.teamColors?.[1] || 'red';

    captainIds.forEach((cId, idx) => {
      const player = room.allPlayers.find((p) => p.id === cId);
      if (!player) return;

      player.isCaptain = true;
      player.status = 'CAPTAIN';
      player.teamId = `team_${idx + 1}`;
      player.teamColor = idx === 0 ? team1Color : team2Color;

      captainsList.push({
        playerId: player.id,
        displayName: player.displayName,
        teamIndex: idx + 1,
        score: player.score,
        avatarUrl: player.avatarUrl,
      });

      const customName = idx === 0 ? room.config.team1Name : room.config.team2Name;
      const teamName = customName && customName.trim() ? customName.trim() : `Đội ${player.displayName}`;

      teamsRecord[`team_${idx + 1}`] = {
        id: `team_${idx + 1}`,
        teamIndex: idx + 1,
        name: teamName,
        captainId: player.id,
        players: [player],
        totalScore: player.score,
      };
    });

    room.captains = captainsList;
    room.teams = teamsRecord;
    room.availablePlayerIds = room.spinResultPlayerIds.filter((id) => !captainIds.includes(id));
  }

  public startDraft(
    roomCode: string,
    hostPlayerId: string,
    onTimeout: (code: string) => void,
    firstPickCaptainIndex?: number
  ): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền bắt đầu Ban/Pick');
    if (room.status !== 'CAPTAIN_PICK') throw new Error('Chỉ có thể bắt đầu Ban/Pick sau khi đã chọn đội trưởng');
    if (room.captains.length < room.config.numCaptains) {
      throw new Error('Chưa chọn đủ đội trưởng để bắt đầu Ban/Pick');
    }

    if (typeof firstPickCaptainIndex === 'number') {
      room.config.firstPickCaptainIndex = firstPickCaptainIndex;
    }

    const firstPickIdx = (room.config.firstPickCaptainIndex || 0) % room.captains.length;
    const firstCaptain = room.captains[firstPickIdx];
    const initialPicks = room.config.draftPattern[0] || 1;
    const hasTimeout = room.config.turnTimeout && room.config.turnTimeout > 0;
    const deadlineMs = hasTimeout ? Date.now() + room.config.turnTimeout * 1000 : 0;

    room.status = 'DRAFTING';
    room.draftState = {
      currentStepIndex: 0,
      currentCaptainIndex: firstPickIdx,
      currentTurnCaptainId: firstCaptain.playerId,
      picksRemainingInStep: initialPicks,
      turnDeadlineMs: deadlineMs,
      firstPickCaptainIndex: firstPickIdx,
      history: [],
    };

    // Set up timeout for first turn
    if (hasTimeout && onTimeout) {
      TimerManager.getInstance().setTurnTimer(roomCode, room.config.turnTimeout, onTimeout);
    }

    this.roomStore.saveRoom(room);
    return room;
  }

  public makePick(
    roomCode: string,
    captainPlayerId: string,
    selectedPlayerId: string,
    onTimeout: (code: string) => void,
    isAutoPick: boolean = false
  ): { room: RoomState; pickedPlayer: Player; isComplete: boolean } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.status !== 'DRAFTING' || !room.draftState) {
      throw new Error('Phòng hiện không trong giai đoạn Ban/Pick');
    }

    if (room.draftState.currentTurnCaptainId !== captainPlayerId) {
      throw new Error('Chưa đến lượt của bạn');
    }

    if (!room.availablePlayerIds.includes(selectedPlayerId)) {
      throw new Error('Người chơi này không khả dụng để chọn');
    }

    const pickedPlayer = room.allPlayers.find((p) => p.id === selectedPlayerId);
    if (!pickedPlayer) throw new Error('Không tìm thấy thông tin người chơi');

    const currentCaptain = room.captains[room.draftState.currentCaptainIndex];
    const teamKey = `team_${currentCaptain.teamIndex}`;
    const team = room.teams[teamKey];
    const teamColor = currentCaptain.teamIndex === 1 ? room.config.teamColors?.[0] : room.config.teamColors?.[1];
    
    if (team) {
      pickedPlayer.status = 'PICKED';
      pickedPlayer.teamId = team.id;
      pickedPlayer.teamColor = teamColor;
      pickedPlayer.pickedAt = new Date();
      (team.players as Player[]).push(pickedPlayer);
      team.totalScore = Math.round((team.players as Player[]).reduce((sum: number, p: Player) => sum + p.score, 0) * 10) / 10;
    }

    room.availablePlayerIds = room.availablePlayerIds.filter((id) => id !== selectedPlayerId);

    room.draftState.history.push({
      captainId: currentCaptain.playerId,
      pickedPlayerId: pickedPlayer.id,
      pickedPlayerName: pickedPlayer.displayName,
      teamIndex: currentCaptain.teamIndex,
      timestamp: Date.now(),
      isAutoPick,
    });

    const nextTurn = resolveNextTurn(
      room.config.draftPattern,
      room.draftState.currentStepIndex,
      room.draftState.picksRemainingInStep,
      room.config.numCaptains,
      room.draftState.firstPickCaptainIndex || 0
    );

    const isPoolEmpty = room.availablePlayerIds.length === 0;

    if (nextTurn.isFinished || isPoolEmpty) {
      room.status = 'FINISHED';
      const summary = calculateMatchBalance(room.teams);
      summary.draftHistory = [...room.draftState.history];
      room.matchSummary = summary;
      this.roomStore.saveRoom(room);
      
      mongoStore.saveRoomWhenFinished(room).catch((err) => {
        console.error('Failed to persist finished room to MongoDB:', err);
      });
      
      return { room, pickedPlayer, isComplete: true };
    }

    const nextCaptain = room.captains[nextTurn.captainIndex];
    const hasTimeout = room.config.turnTimeout && room.config.turnTimeout > 0;

    room.draftState.currentStepIndex = nextTurn.stepIndex;
    room.draftState.currentCaptainIndex = nextTurn.captainIndex;
    room.draftState.currentTurnCaptainId = nextCaptain.playerId;
    room.draftState.picksRemainingInStep = nextTurn.picksLeft;
    room.draftState.turnDeadlineMs = hasTimeout ? Date.now() + room.config.turnTimeout * 1000 : 0;

    // Set up timeout for next turn
    if (hasTimeout && onTimeout) {
      TimerManager.getInstance().setTurnTimer(roomCode, room.config.turnTimeout, onTimeout);
    } else {
      TimerManager.getInstance().clearTurnTimer(roomCode);
    }

    this.roomStore.saveRoom(room);

    return { room, pickedPlayer, isComplete: false };
  }

  public autoPick(roomCode: string, onTimeout: (code: string) => void): { room: RoomState; pickedPlayer?: Player; isComplete: boolean } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room || room.status !== 'DRAFTING' || !room.draftState) {
      return { room: room as RoomState, isComplete: false };
    }

    if (room.availablePlayerIds.length === 0) {
      room.status = 'FINISHED';
      const summary = calculateMatchBalance(room.teams);
      summary.draftHistory = [...room.draftState.history];
      room.matchSummary = summary;
      this.roomStore.saveRoom(room);
      
      mongoStore.saveRoomWhenFinished(room).catch((err) => {
        console.error('Failed to persist finished room to MongoDB:', err);
      });
      
      return { room, isComplete: true };
    }

    // Clear existing timer before making auto pick
    TimerManager.getInstance().clearTurnTimer(roomCode);

    const availablePlayers = room.allPlayers.filter((p) => room.availablePlayerIds.includes(p.id));
    availablePlayers.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const chosen = availablePlayers[0];

    return this.makePick(roomCode, room.draftState.currentTurnCaptainId, chosen.id, onTimeout, true);
  }

  public lockBets(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền chốt kèo');
    if (room.status !== 'FINISHED') throw new Error('Chỉ có thể chốt kèo ở màn hình kết quả');
    if (room.betsLocked) throw new Error('Kèo đã được chốt trước đó');

    room.betsLocked = true;
    room.betsLockedAt = Date.now();
    this.roomStore.saveRoom(room);
    mongoStore.saveRoomWhenFinished(room).catch((err) => {
      console.error('Failed to persist locked bets to MongoDB:', err);
    });
    return room;
  }

  public resetRoom(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền đặt lại phòng');
    if (room.status !== 'FINISHED') throw new Error('Chỉ có thể đặt lại phòng sau khi trận đấu kết thúc');

    const newCode = this.generateRoomCode();
    const resetPlayers: Player[] = room.allPlayers.map((player) => ({
      id: player.id,
      userId: player.userId,
      displayName: player.displayName,
      score: player.score,
      avatarUrl: player.avatarUrl,
      isManual: player.isManual,
      status: 'IN_WAITING',
      socketId: player.socketId,
      isSurePick: false,
    }));

    const newRoom: RoomState = {
      code: newCode,
      // Giữ nguyên player id/host id để token phiên cũ vẫn dùng được khi rejoin
      hostId: room.hostId,
      hostDisplayName: room.hostDisplayName,
      status: 'WAITING',
      config: {
        ...room.config,
        draftPattern: [...room.config.draftPattern],
        teamColors: [...room.config.teamColors] as [string, string],
        ...(room.config.eventProbabilities
          ? { eventProbabilities: { ...room.config.eventProbabilities } }
          : {}),
      },
      allPlayers: resetPlayers,
      spinResultPlayerIds: [],
      selectedCaptainIds: [],
      availablePlayerIds: [],
      captains: [],
      teams: {},
      draftState: null,
      matchSummary: null,
      serverTimeMs: Date.now(),
    };

    this.roomStore.deleteRoom(roomCode);
    TimerManager.getInstance().clearTurnTimer(roomCode);
    this.roomStore.saveRoom(newRoom);
    return newRoom;
  }

  public leaveRoom(roomCode: string, playerId: string): { room: RoomState | null; removed: boolean } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) return { room: null, removed: false };
    if (room.status !== 'WAITING') return { room, removed: false };

    const playerIndex = room.allPlayers.findIndex((p) => p.id === playerId);
    if (playerIndex === -1) return { room, removed: false };

    const player = room.allPlayers[playerIndex];
    if (player.isManual) return { room, removed: false };

    room.allPlayers.splice(playerIndex, 1);
    this.roomStore.clearPlayerToken(playerId);

    if (room.hostId === playerId) {
      if (room.allPlayers.length > 0) {
        const nextHost = room.allPlayers[0];
        room.hostId = nextHost.id;
        room.hostDisplayName = nextHost.displayName;
      } else {
        this.roomStore.deleteRoom(roomCode);
        return { room: null, removed: true };
      }
    }

    this.roomStore.saveRoom(room);
    return { room, removed: true };
  }

  public handlePlayerDisconnect(roomCode: string, playerId: string): { room: RoomState | null; removed: boolean } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) return { room: null, removed: false };

    // Giữ nguyên đội hình khi trận đang diễn ra để không phá vỡ lượt pick và cho phép reconnect
    if (room.status !== 'WAITING') {
      return { room, removed: false };
    }

    const playerIndex = room.allPlayers.findIndex((p) => p.id === playerId);
    if (playerIndex === -1) return { room, removed: false };

    const player = room.allPlayers[playerIndex];
    
    // Don't remove manual players
    if (player.isManual) return { room, removed: false };

    room.allPlayers.splice(playerIndex, 1);
    this.roomStore.clearPlayerToken(playerId);

    if (room.hostId === playerId) {
      if (room.allPlayers.length > 0) {
        const nextHost = room.allPlayers[0];
        room.hostId = nextHost.id;
        room.hostDisplayName = nextHost.displayName;
      } else {
        this.roomStore.deleteRoom(roomCode);
        return { room: null, removed: true };
      }
    }

    this.roomStore.saveRoom(room);
    return { room, removed: true };
  }
}