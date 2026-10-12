import {
  calculateMatchBalance,
  CaptainInfo,
  DEFAULT_ROOM_CONFIG,
  Player,
  resolveNextTurn,
  RoomConfig,
  RoomState,
  Team,
} from '@banpick/shared';
import { v4 as uuidv4 } from 'uuid';
import { RoomStore } from '../store/roomStore';
import { TimerManager } from './timerManager';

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
  private timerManager = TimerManager.getInstance();

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  public createRoom(
    hostDisplayName: string,
    hostScore?: number,
    configOverrides?: Partial<RoomConfig>
  ): { room: RoomState; hostPlayer: Player } {
    const code = this.generateRoomCode();
    const hostPlayerId = uuidv4();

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
      teamColors: configOverrides?.teamColors || ['blue', 'red'], // Default colors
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
    return { room, hostPlayer };
  }

  public getRoom(roomCode: string): RoomState | undefined {
    return this.roomStore.getRoom(roomCode);
  }

  public joinRoom(
    roomCode: string,
    displayName: string,
    socketId: string,
    score?: number,
    userId?: string,
    avatarUrl?: string
  ): { room: RoomState; player: Player } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) {
      throw new Error('Phòng không tồn tại');
    }
    const safeAvatarUrl = avatarUrl ? validateAvatarUrl(avatarUrl) : undefined;

    // Check if player already exists in room by userId or displayName
    let player = room.allPlayers.find(
      (p) =>
        (userId && (p.id === userId || p.userId === userId)) ||
        p.displayName.toLowerCase() === displayName.toLowerCase()
    );

    if (player) {
      // Reconnect existing player
      player.socketId = socketId;
      if (typeof score === 'number' && !isNaN(score)) player.score = score;
      if (safeAvatarUrl) player.avatarUrl = safeAvatarUrl;
    } else {
      if (room.status !== 'WAITING') {
        throw new Error('Phòng đấu đã bắt đầu, không thể tham gia thêm người chơi mới');
      }

      player = {
        id: uuidv4(),
        userId,
        displayName,
        avatarUrl: safeAvatarUrl,
        score: typeof score === 'number' && !isNaN(score) ? score : 15,
        isManual: false,
        status: 'IN_WAITING',
        socketId,
      };
      room.allPlayers.push(player);
    }

    this.roomStore.registerSocket(socketId, room.code, player.id);
    this.roomStore.saveRoom(room);
    return { room, player };
  }

  public updatePlayerProfile(
    roomCode: string,
    socketId: string,
    targetPlayerId: string,
    updates: { score?: number; avatarUrl?: string }
  ): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');

    const socketEntry = this.roomStore.getSocketEntry(socketId);
    if (!socketEntry || socketEntry.roomCode !== room.code.toUpperCase()) {
      throw new Error('Bạn cần tham gia phòng trước khi cập nhật hồ sơ');
    }

    const requester = room.allPlayers.find((player) => player.id === socketEntry.playerId);
    const target = room.allPlayers.find((player) => player.id === targetPlayerId);
    if (!requester || !target) throw new Error('Không tìm thấy người chơi');

    const isHost = requester.id === room.hostId;
    if (!isHost && requester.id !== target.id) {
      throw new Error('Bạn chỉ được cập nhật hồ sơ của chính mình');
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

    if (updates.score === undefined && updates.avatarUrl === undefined) {
      throw new Error('Không có thông tin nào để cập nhật');
    }

    room.captains = room.captains.map((captain) =>
      captain.playerId === target.id
        ? { ...captain, score: target.score, avatarUrl: target.avatarUrl }
        : captain
    );

    const syncPlayerSnapshot = (player: Player) => {
      if (player.id === target.id) {
        player.score = target.score;
        player.avatarUrl = target.avatarUrl;
      }
    };
    Object.values(room.teams).forEach((team) => team.players.forEach(syncPlayerSnapshot));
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

    // Limit: 20 people per bulk import
    if (lines.length > 20) {
      throw new Error('Chỉ được nhập tối đa 20 người chơi một lần');
    }

    const newPlayers: Player[] = [];

    lines.forEach((line) => {
      const trimmed = line.trim();
      // Split by space: "tên điểm" or "tên  điểm"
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
    if (room.status !== 'WAITING') throw new Error('Không thể đổi cấu hình khi trận đấu đã diễn ra');

    room.config = {
      ...room.config,
      ...partialConfig,
    };

    if (partialConfig.team1Name && room.teams['team_1']) {
      room.teams['team_1'].name = partialConfig.team1Name;
    }
    if (partialConfig.team2Name && room.teams['team_2']) {
      room.teams['team_2'].name = partialConfig.team2Name;
    }

    this.roomStore.saveRoom(room);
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

    // Filter candidate players based on participantIds (if specified and valid)
    let candidatePlayers = room.allPlayers;
    if (participantIds && participantIds.length > 0) {
      candidatePlayers = room.allPlayers.filter((p) => participantIds.includes(p.id));
    }

    if (candidatePlayers.length < room.config.numCaptains) {
      throw new Error(`Cần tối thiểu ${room.config.numCaptains} người chơi tham gia quay số để chọn đội trưởng`);
    }

    const maxP = Math.min(room.config.maxPlayers, candidatePlayers.length);
    // Shuffle candidate players
    const shuffled = [...candidatePlayers].sort(() => 0.5 - Math.random());
    const topPlayers = shuffled.slice(0, maxP);

    // Update statuses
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
    this.roomStore.saveRoom(room);

    return { room, topPlayers };
  }

  public completeSpin(roomCode: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');

    if (room.config.captainSelectionMethod === 'HOST_SELECT') {
      room.status = 'CAPTAIN_PICK';
    } else {
      // RANDOM: Select K random captains from topPlayers
      const shuffled = [...room.spinResultPlayerIds].sort(() => 0.5 - Math.random());
      const captainIds = shuffled.slice(0, room.config.numCaptains);
      this.applyCaptains(room, captainIds);
      room.status = 'CAPTAIN_PICK'; // Ready to start draft or host can review
    }

    this.roomStore.saveRoom(room);
    return room;
  }

  public setSelectedCaptains(roomCode: string, hostPlayerId: string, captainIds: string[]): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền chọn đội trưởng');

    room.selectedCaptainIds = captainIds;
    this.roomStore.saveRoom(room);
    return room;
  }

  public assignCaptains(roomCode: string, hostPlayerId: string, captainIds: string[]): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền gán đội trưởng');

    if (captainIds.length !== room.config.numCaptains) {
      throw new Error(`Vui lòng chọn đúng ${room.config.numCaptains} đội trưởng`);
    }

    // Verify all captain IDs are within spinResultPlayerIds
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
      // Swap the 2 captains in room.captains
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

    // Get team colors from config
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

    // Available players for picking = Top players minus the captains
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

    if (hasTimeout) {
      this.timerManager.setTurnTimer(room.code, room.config.turnTimeout, onTimeout);
    } else {
      this.timerManager.clearTurnTimer(room.code);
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

    // Verify it is this captain's turn
    if (room.draftState.currentTurnCaptainId !== captainPlayerId) {
      throw new Error('Chưa đến lượt của bạn');
    }

    // Verify player is available
    if (!room.availablePlayerIds.includes(selectedPlayerId)) {
      throw new Error('Người chơi này không khả dụng để chọn');
    }

    const pickedPlayer = room.allPlayers.find((p) => p.id === selectedPlayerId);
    if (!pickedPlayer) throw new Error('Không tìm thấy thông tin người chơi');

    // Add player to the active team
    const currentCaptain = room.captains[room.draftState.currentCaptainIndex];
    const teamKey = `team_${currentCaptain.teamIndex}`;
    const team = room.teams[teamKey];
    const teamColor = currentCaptain.teamIndex === 1 ? room.config.teamColors?.[0] : room.config.teamColors?.[1];
    
    if (team) {
      pickedPlayer.status = 'PICKED';
      pickedPlayer.teamId = team.id;
      pickedPlayer.teamColor = teamColor;
      pickedPlayer.pickedAt = new Date();
      team.players.push(pickedPlayer);
      team.totalScore = Math.round(team.players.reduce((sum, p) => sum + p.score, 0) * 10) / 10;
    }

    // Remove from available list
    room.availablePlayerIds = room.availablePlayerIds.filter((id) => id !== selectedPlayerId);

    // Record draft history
    room.draftState.history.push({
      captainId: currentCaptain.playerId,
      pickedPlayerId: pickedPlayer.id,
      pickedPlayerName: pickedPlayer.displayName,
      teamIndex: currentCaptain.teamIndex,
      timestamp: Date.now(),
      isAutoPick,
    });

    // Check if available pool is empty OR pattern finished
    const nextTurn = resolveNextTurn(
      room.config.draftPattern,
      room.draftState.currentStepIndex,
      room.draftState.picksRemainingInStep,
      room.config.numCaptains,
      room.draftState.firstPickCaptainIndex || 0
    );

    const isPoolEmpty = room.availablePlayerIds.length === 0;

    if (nextTurn.isFinished || isPoolEmpty) {
      // Completed draft!
      this.timerManager.clearTurnTimer(room.code);
      room.status = 'FINISHED';
      const summary = calculateMatchBalance(room.teams);
      summary.draftHistory = [...room.draftState.history];
      room.matchSummary = summary;
      this.roomStore.saveRoom(room);
      return { room, pickedPlayer, isComplete: true };
    }

    // Advance to next pick/step
    const nextCaptain = room.captains[nextTurn.captainIndex];
    const hasTimeout = room.config.turnTimeout && room.config.turnTimeout > 0;

    room.draftState.currentStepIndex = nextTurn.stepIndex;
    room.draftState.currentCaptainIndex = nextTurn.captainIndex;
    room.draftState.currentTurnCaptainId = nextCaptain.playerId;
    room.draftState.picksRemainingInStep = nextTurn.picksLeft;
    room.draftState.turnDeadlineMs = hasTimeout ? Date.now() + room.config.turnTimeout * 1000 : 0;

    if (hasTimeout) {
      this.timerManager.setTurnTimer(room.code, room.config.turnTimeout, onTimeout);
    } else {
      this.timerManager.clearTurnTimer(room.code);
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
      return { room, isComplete: true };
    }

    // Pick player with highest score
    const availablePlayers = room.allPlayers.filter((p) => room.availablePlayerIds.includes(p.id));
    availablePlayers.sort((a, b) => b.score - a.score);
    const chosen = availablePlayers[0];

    return this.makePick(roomCode, room.draftState.currentTurnCaptainId, chosen.id, onTimeout, true);
  }

  public resetRoom(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    if (room.hostId !== hostPlayerId) throw new Error('Chỉ có Host mới có quyền đặt lại phòng');

    this.timerManager.clearTurnTimer(room.code);

    room.status = 'WAITING';
    room.spinResultPlayerIds = [];
    room.availablePlayerIds = [];
    room.captains = [];
    room.teams = {};
    room.draftState = null;
    room.matchSummary = null;

    room.allPlayers.forEach((p) => {
      p.status = 'IN_WAITING';
      p.isCaptain = false;
      p.teamId = undefined;
    });

    this.roomStore.saveRoom(room);
    return room;
  }

  public handlePlayerDisconnect(roomCode: string, playerId: string): { room: RoomState | null; removed: boolean } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) return { room: null, removed: false };

    // Only auto-remove during WAITING phase
    if (room.status !== 'WAITING') {
      return { room, removed: false };
    }

    const playerIndex = room.allPlayers.findIndex((p) => p.id === playerId);
    if (playerIndex === -1) return { room, removed: false };

    const player = room.allPlayers[playerIndex];
    // Do not remove manual players (added via text by host)
    if (player.isManual) return { room, removed: false };

    // Remove player from list
    room.allPlayers.splice(playerIndex, 1);

    // If host disconnected, transfer host to next player or delete if empty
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
