import {
  calculateMatchBalance,
  Player,
  resolveNextTurn,
  resolveTeamColor,
  resolveTeamName,
  RoomConfig,
  RoomState,
} from '@banpick/shared';
import { v4 as uuidv4 } from 'uuid';
import { mongoStore } from '../store/mongoStore';
import { RoomStore } from '../store/roomStore';
import { TimerManager } from './timerManager';
import { buildInitialConfig, cloneConfig, makeRoomCode, mergeConfig } from './room/config';
import {
  detachPlayer as removePlayerFromRoom,
  normalizeScore,
  parseBulkPlayerLines,
  syncPlayerSnapshot,
  validateAvatarUrl,
  MAX_ROOM_PLAYERS,
} from './room/players';
import {
  applyCaptains as assignCaptainTeams,
  assertCaptainTierCapacity,
  buildSpinResult,
  pickCaptainIds,
} from './room/spin';
import {
  getPlayerSelectionPreview,
  selectTopPlayersWithHistory,
} from './room/playerSelection';
import { lockRankingRound, saveRankingDraft, unlockRankingRound } from './room/ranking';
import { applyAutoAssignedTeams } from './room/autoTeams';
import { syncMmrForPlayers } from './leaderboard';

const OFFLINE_CAPTAIN_AUTOPICK_SECONDS = 15;

export class RoomService {
  private roomStore = RoomStore.getInstance();
  private readonly spinStarts = new Set<string>();

  private generateRoomCode(): string {
    let code = makeRoomCode();
    while (this.roomStore.getRoom(code)) code = makeRoomCode();
    return code;
  }

  private requireRoom(roomCode: string): RoomState {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) throw new Error('Phòng không tồn tại');
    return room;
  }

  private requireHost(room: RoomState, hostPlayerId: string, action: string): void {
    if (room.hostId !== hostPlayerId) throw new Error(`Chỉ có Host mới có quyền ${action}`);
  }

  public createRoom(
    host: { id?: string; displayName: string; score?: number; avatarUrl?: string; gameId?: string },
    configOverrides?: Partial<RoomConfig>
  ): { room: RoomState; hostPlayer: Player; hostToken: string } {
    const code = this.generateRoomCode();
    const hostPlayerId = uuidv4();
    const hostToken = uuidv4();
    this.roomStore.setPlayerToken(hostPlayerId, hostToken);

    const hostPlayer: Player = {
      id: hostPlayerId,
      userId: host.id,
      displayName: host.displayName,
      score: normalizeScore(host.score),
      gameId: host.gameId,
      avatarUrl: host.avatarUrl ? validateAvatarUrl(host.avatarUrl) : undefined,
      isManual: false,
      status: 'IN_WAITING',
    };

    const room: RoomState = {
      code,
      hostId: hostPlayerId,
      hostDisplayName: host.displayName,
      status: 'WAITING',
      config: buildInitialConfig(configOverrides),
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
    sessionToken?: string,
    gameId?: string
  ): Promise<{ room: RoomState; player: Player; playerToken: string }> {
    const room = this.requireRoom(roomCode);
    const safeAvatarUrl = avatarUrl ? validateAvatarUrl(avatarUrl) : undefined;

    // Danh tính mạnh là userId; chỉ khi không khớp tài khoản nào mới so tên hiển thị.
    // So tên phân biệt hoa/thường để "DK" và "dk" là hai tài khoản khác nhau vẫn vào chung phòng được.
    const existingPlayer =
      room.allPlayers.find((p) => !!userId && (p.id === userId || p.userId === userId)) ||
      room.allPlayers.find((p) => p.displayName === displayName);

    if (existingPlayer) {
      const expectedToken = this.roomStore.getPlayerToken(existingPlayer.id);
      const isSessionMatch = !!sessionToken && !!expectedToken && sessionToken === expectedToken;
      // Tài khoản đã đăng nhập là danh tính mạnh: cùng userId thì được vào lại,
      // không phụ thuộc token phiên cũ (ví dụ đổi thiết bị).
      const isSameAccount =
        !!userId && (existingPlayer.userId === userId || existingPlayer.id === userId);

      if (isSessionMatch || isSameAccount) {
        existingPlayer.socketId = socketId;
        if (userId) existingPlayer.userId = userId;
        existingPlayer.displayName = displayName;
        if (typeof score === 'number' && !isNaN(score) && room.status === 'WAITING')
          existingPlayer.score = score;
        if (safeAvatarUrl) existingPlayer.avatarUrl = safeAvatarUrl;
        if (userId && gameId !== undefined) existingPlayer.gameId = gameId || undefined;
        if (room.hostId === existingPlayer.id) room.hostDisplayName = displayName;
        this.roomStore.saveRoom(room);
        return { room, player: existingPlayer, playerToken: expectedToken || sessionToken || '' };
      }

      // Người lạ không được mạo danh người đã có trong phòng
      if (room.status !== 'FINISHED') {
        throw new Error(
          'Tên hiển thị này đã được sử dụng trong phòng. Hãy chọn tên khác hoặc vào lại bằng đúng phiên trước.'
        );
      }
      // Phòng đã kết thúc: cho phép xem với tư cách khán giả tạm thời
      return this.buildSpectator(room, displayName, socketId, score, userId, safeAvatarUrl);
    }

    if (room.status === 'FINISHED') {
      return this.buildSpectator(room, displayName, socketId, score, userId, safeAvatarUrl);
    }

    if (room.status !== 'WAITING') {
      throw new Error('Phòng đấu đã bắt đầu, không thể tham gia thêm người chơi mới');
    }

    if (room.allPlayers.length >= MAX_ROOM_PLAYERS) {
      throw new Error(`Phòng đã đủ ${MAX_ROOM_PLAYERS} người chơi`);
    }

    const player: Player = {
      id: uuidv4(),
      userId,
      displayName,
      avatarUrl: safeAvatarUrl,
      score: normalizeScore(score),
      gameId: gameId || undefined,
      isManual: false,
      status: 'IN_WAITING',
      socketId,
    };
    const playerToken = uuidv4();
    room.allPlayers.push(player);
    this.roomStore.setPlayerToken(player.id, playerToken);

    this.roomStore.saveRoom(room);
    return { room, player, playerToken };
  }

  /** Phòng đã kết thúc chỉ còn chế độ xem: khách không được ghi vào danh sách phòng. */
  private buildSpectator(
    room: RoomState,
    displayName: string,
    socketId: string,
    score: number | undefined,
    userId: string | undefined,
    avatarUrl: string | undefined
  ): { room: RoomState; player: Player; playerToken: string } {
    return {
      room,
      player: {
        id: uuidv4(),
        userId,
        displayName,
        avatarUrl,
        score: normalizeScore(score),
        isManual: false,
        status: 'BENCH',
        socketId,
      },
      playerToken: '',
    };
  }

  public updatePlayerProfile(
    roomCode: string,
    socketId: string,
    targetPlayerId: string,
    updates: { score?: number; avatarUrl?: string; displayName?: string; surePick?: boolean }
  ): RoomState {
    const room = this.requireRoom(roomCode);

    const target = room.allPlayers.find((player) => player.id === targetPlayerId);
    if (!target) throw new Error('Không tìm thấy người chơi');

    const requester = room.allPlayers.find(
      (player) => player.id === socketId || player.socketId === socketId
    );
    if (!requester) throw new Error('Không tìm thấy người chơi');

    const isHost = requester.id === room.hostId;
    const isSelfUpdate = requester.id === targetPlayerId;
    if (!isHost && !isSelfUpdate) {
      throw new Error('Bạn chỉ được cập nhật hồ sơ của chính mình hoặc phải là Host');
    }

    if (updates.surePick !== undefined) {
      if (!isHost) throw new Error('Chỉ có Host mới được cập nhật Sure Pick');
      if (room.status !== 'WAITING') throw new Error('Chỉ có thể cập nhật Sure Pick khi phòng đang chờ');
      target.isSurePick = updates.surePick;
    }

    if (updates.score !== undefined) {
      if (room.status !== 'WAITING') throw new Error('Chỉ có thể sửa điểm khi phòng đang chờ');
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
        if (room.hostId === target.id) room.hostDisplayName = trimmedName;
      }
    }

    if (
      updates.score === undefined &&
      updates.avatarUrl === undefined &&
      updates.displayName === undefined &&
      updates.surePick === undefined
    ) {
      throw new Error('Không có thông tin nào để cập nhật');
    }

    syncPlayerSnapshot(room, target);
    this.roomStore.saveRoom(room);
    return room;
  }

  public addManualPlayer(
    roomCode: string,
    hostPlayerId: string,
    displayName: string,
    score: number
  ): { room: RoomState; player: Player } {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'thêm người chơi');
    if (room.status !== 'WAITING') throw new Error('Không thể thêm người chơi khi phòng đã bắt đầu');
    if (room.allPlayers.length >= MAX_ROOM_PLAYERS) {
      throw new Error(`Phòng đã đủ ${MAX_ROOM_PLAYERS} người chơi`);
    }

    const newPlayer: Player = {
      id: uuidv4(),
      displayName,
      score: normalizeScore(score),
      isManual: true,
      status: 'IN_WAITING',
    };

    room.allPlayers.push(newPlayer);
    this.roomStore.saveRoom(room);
    return { room, player: newPlayer };
  }

  public removePlayer(roomCode: string, hostPlayerId: string, playerId: string): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'xóa người chơi');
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
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'thêm người chơi');
    if (room.status !== 'WAITING') throw new Error('Không thể thêm người chơi khi phòng đã bắt đầu');

    const parsed = parseBulkPlayerLines(input, MAX_ROOM_PLAYERS - room.allPlayers.length);
    const newPlayers: Player[] = parsed.map(({ displayName, score }) => ({
      id: uuidv4(),
      displayName,
      score,
      isManual: true,
      status: 'IN_WAITING',
    }));

    room.allPlayers.push(...newPlayers);
    this.roomStore.saveRoom(room);
    return { room, addedCount: newPlayers.length, players: newPlayers };
  }

  public updateConfig(roomCode: string, hostPlayerId: string, partialConfig: Partial<RoomConfig>): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'chỉnh sửa cấu hình');
    if (room.status !== 'WAITING') {
      throw new Error('Không thể đổi cấu hình vòng đấu khi trận đấu đã diễn ra');
    }

    room.config = mergeConfig(room.config, partialConfig);

    Object.values(room.teams).forEach((team) => {
      team.name = resolveTeamName(room.config, team.teamIndex - 1);
    });

    this.roomStore.saveRoom(room);
    return room;
  }

  public async finishClanReroll(
    roomCode: string,
    hostPlayerId: string,
    result: import('@banpick/shared').ClanRollResult | import('@banpick/shared').ClanRollResult[]
  ): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'cập nhật Clan');
    if (!room.matchSummary) {
      throw new Error('Chưa có thông tin kết thúc trận đấu');
    }
    if (!room.betsLocked) {
      throw new Error('Cần chốt kèo trước khi mở Tộc/Hệ');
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

  public async saveRankedMatch(
    roomCode: string,
    roundNumber: number,
    playerIds: string[],
    actor: string
  ): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    saveRankingDraft(room, roundNumber, playerIds, actor);
    return this.persistRanking(room);
  }

  public async lockRankedMatch(
    roomCode: string,
    roundNumber: number,
    playerIds: string[],
    actor: string
  ): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    lockRankingRound(room, roundNumber, playerIds, actor);
    return this.persistRanking(room);
  }

  public async unlockRankedMatch(roomCode: string, roundNumber: number, actor: string): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    unlockRankingRound(room, roundNumber, actor);
    return this.persistRanking(room);
  }

  private async persistRanking(room: RoomState): Promise<RoomState> {
    room.serverTimeMs = Date.now();
    this.roomStore.saveRoom(room);
    await mongoStore.saveRoomWhenFinished(room);
    await this.syncRankingMmr(room);
    return room;
  }

  /** MMR của người chơi bám theo điểm trung bình; lỗi đồng bộ không được làm hỏng thao tác xếp hạng. */
  private async syncRankingMmr(room: RoomState): Promise<void> {
    const userIds = (room.matchSummary?.teams || []).flatMap((team) =>
      team.players.map((player) => player.userId)
    );
    try {
      await syncMmrForPlayers(userIds);
    } catch (err) {
      console.error('Không đồng bộ được MMR sau khi xếp hạng:', err);
    }
  }

  public getPlayerSelectionPreview(roomCode: string) {
    const room = this.requireRoom(roomCode);
    return getPlayerSelectionPreview(room);
  }

  public async startSpin(
    roomCode: string,
    hostPlayerId: string,
    participantIds?: string[]
  ): Promise<{ room: RoomState; topPlayers: Player[] }> {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'kích hoạt quay danh sách');
    if (room.status !== 'WAITING') throw new Error('Chỉ có thể quay số khi phòng đang chờ');

    if (this.spinStarts.has(room.code)) {
      throw new Error('Đang chuẩn bị quay, vui lòng không bấm lại');
    }
    this.spinStarts.add(room.code);

    try {
      const currentRoom = this.requireRoom(roomCode);
      const requestedIds = participantIds?.length
        ? new Set(participantIds)
        : currentRoom.lobbyParticipantIds?.length
          ? new Set(currentRoom.lobbyParticipantIds)
          : null;
      const candidatePlayers = requestedIds
        ? currentRoom.allPlayers.filter((p) => requestedIds.has(p.id))
        : [...currentRoom.allPlayers];

      if (candidatePlayers.length < currentRoom.config.numCaptains) {
        throw new Error(
          `Cần tối thiểu ${currentRoom.config.numCaptains} người chơi tham gia quay số để chọn đội trưởng`
        );
      }

      const { topPlayers, profiles } = await selectTopPlayersWithHistory(currentRoom, candidatePlayers);

      if (
        currentRoom.config.captainSelectionMethod === 'RANDOM_SAME_TIER' &&
        currentRoom.config.captainTierPickMode &&
        currentRoom.config.captainTierPickMode !== 'RANDOM'
      ) {
        assertCaptainTierCapacity(topPlayers, currentRoom.config.numCaptains, currentRoom.config.captainTierPickMode);
      }

      const topPlayerIds = topPlayers.map((p) => p.id);
      currentRoom.allPlayers.forEach((p) => {
        p.status = topPlayerIds.includes(p.id) ? 'IN_SPIN_RESULT' : 'BENCH';
      });

      currentRoom.spinResultPlayerIds = topPlayerIds;
      currentRoom.status = 'SPINNING';

      const spinResult = buildSpinResult(currentRoom, topPlayerIds, candidatePlayers.map((p) => p.id));
      currentRoom.spinState = spinResult
        ? { status: 'RUNNING', startTimeMs: Date.now(), spinResult }
        : undefined;

      this.roomStore.saveRoom(currentRoom);

      if (profiles.length > 0) {
        const eligibleCount = profiles.filter((profile) => profile.eligible).length;
        const weightedCount = profiles.filter((profile) => profile.weight < 1).length;
        const restCount = profiles.filter((profile) => profile.restRequired).length;
        console.log(
          `[SELECTION] room=${currentRoom.code} mode=${currentRoom.config.playerSelectionMode ?? 'UNIFORM'}`
            + ` window=${currentRoom.config.playerSelectionWindowSize ?? 5}`
            + ` policy=${currentRoom.config.playerSelectionFullWindowPolicy ?? 'ALLOW'}`
            + ` candidates=${candidatePlayers.length} eligible=${eligibleCount}`
            + ` weighted=${weightedCount} resting=${restCount} top=${topPlayerIds.length}`
        );
      }

      return { room: currentRoom, topPlayers };
    } finally {
      this.spinStarts.delete(room.code);
    }
  }

  public completeSpin(roomCode: string): RoomState {
    const room = this.requireRoom(roomCode);
    if (room.status !== 'SPINNING') throw new Error('Phòng không trong trạng thái quay số');

    if (room.spinState) {
      room.spinState.status = 'FINISHED';
    }

    // Chia đội tự động: bỏ qua giai đoạn chọn đội trưởng/Ban-Pick và chốt trận ngay.
    if (room.config.teamAssignmentMode === 'AUTO_TIER') {
      this.autoAssignTeamsAndFinish(room);
      return room;
    }

    // HOST_SELECT để host tự chỉ định ở màn chọn đội trưởng, các chế độ khác bốc sẵn tại đây.
    if (room.config.captainSelectionMethod !== 'HOST_SELECT') {
      const topPlayers = room.spinResultPlayerIds
        .map((id) => room.allPlayers.find((p) => p.id === id))
        .filter((p): p is Player => !!p);

      assignCaptainTeams(room, pickCaptainIds(room, topPlayers));
    }
    room.status = 'CAPTAIN_PICK';

    this.roomStore.saveRoom(room);
    return room;
  }

  private autoAssignTeamsAndFinish(room: RoomState): void {
    const participants = room.spinResultPlayerIds
      .map((id) => room.allPlayers.find((player) => player.id === id))
      .filter((player): player is Player => !!player);

    applyAutoAssignedTeams(room, participants);
    room.status = 'FINISHED';
    TimerManager.getInstance().clearTurnTimer(room.code);
    const summary = calculateMatchBalance(room.teams);
    summary.draftHistory = [];
    room.matchSummary = summary;
    room.serverTimeMs = Date.now();
    this.roomStore.saveRoom(room);

    mongoStore.saveRoomWhenFinished(room).catch((err) => {
      console.error('Failed to persist auto-assigned room to MongoDB:', err);
    });
  }

  public setSelectedCaptains(roomCode: string, hostPlayerId: string, captainIds: string[]): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'chọn đội trưởng');
    if (room.status !== 'CAPTAIN_PICK')
      throw new Error('Chỉ có thể chọn đội trưởng trong giai đoạn chọn đội trưởng');

    room.selectedCaptainIds = captainIds;
    this.roomStore.saveRoom(room);
    return room;
  }

  public assignCaptains(roomCode: string, hostPlayerId: string, captainIds: string[]): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'gán đội trưởng');
    if (room.status !== 'CAPTAIN_PICK')
      throw new Error('Chỉ có thể gán đội trưởng trong giai đoạn chọn đội trưởng');
    if (captainIds.length !== room.config.numCaptains) {
      throw new Error(`Vui lòng chọn đúng ${room.config.numCaptains} đội trưởng`);
    }
    for (const captainId of captainIds) {
      if (!room.spinResultPlayerIds.includes(captainId)) {
        throw new Error('Đội trưởng phải thuộc danh sách Top người chơi vừa quay');
      }
    }

    room.selectedCaptainIds = captainIds;
    assignCaptainTeams(room, captainIds);
    this.roomStore.saveRoom(room);
    return room;
  }

  public swapCaptains(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'đổi đội');
    if (room.status !== 'CAPTAIN_PICK' && room.status !== 'WAITING') {
      throw new Error('Chỉ có thể đổi đội trước khi bắt đầu Ban/Pick');
    }

    if (room.captains.length >= 2) {
      // Xoay vòng toàn bộ đội trưởng để đổi thứ tự đội cho mọi chế độ 2+ đội.
      const rotated = [
        ...room.captains.slice(1).map((captain) => captain.playerId),
        room.captains[0].playerId,
      ];
      assignCaptainTeams(room, rotated);
    } else if (room.selectedCaptainIds && room.selectedCaptainIds.length >= 2) {
      room.selectedCaptainIds = [room.selectedCaptainIds[1], room.selectedCaptainIds[0]];
    }

    this.roomStore.saveRoom(room);
    return room;
  }


  public startDraft(
    roomCode: string,
    hostPlayerId: string,
    onTimeout: (code: string) => void,
    firstPickCaptainIndex?: number
  ): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'bắt đầu Ban/Pick');
    if (room.status !== 'CAPTAIN_PICK')
      throw new Error('Chỉ có thể bắt đầu Ban/Pick sau khi đã chọn đội trưởng');
    if (room.captains.length < room.config.numCaptains) {
      throw new Error('Chưa chọn đủ đội trưởng để bắt đầu Ban/Pick');
    }

    if (typeof firstPickCaptainIndex === 'number') {
      room.config.firstPickCaptainIndex = firstPickCaptainIndex;
    }

    const firstPickIdx = (room.config.firstPickCaptainIndex || 0) % room.captains.length;
    const hasTimeout = room.config.turnTimeout && room.config.turnTimeout > 0;

    room.status = 'DRAFTING';
    room.draftState = {
      currentStepIndex: 0,
      currentCaptainIndex: firstPickIdx,
      currentTurnCaptainId: room.captains[firstPickIdx].playerId,
      picksRemainingInStep: room.config.draftPattern[0] || 1,
      turnDeadlineMs: hasTimeout ? Date.now() + room.config.turnTimeout * 1000 : 0,
      firstPickCaptainIndex: firstPickIdx,
      history: [],
    };

    this.armTurnTimer(room, onTimeout);
    this.roomStore.saveRoom(room);
    this.ensureOfflineCaptainFallback(roomCode, onTimeout);
    return room;
  }

  private armTurnTimer(room: RoomState, onTimeout: (code: string) => void): void {
    const timeout = room.config.turnTimeout;
    if (timeout && timeout > 0 && onTimeout) {
      TimerManager.getInstance().setTurnTimer(room.code, timeout, onTimeout);
    } else {
      TimerManager.getInstance().clearTurnTimer(room.code);
    }
  }

  public makePick(
    roomCode: string,
    captainPlayerId: string,
    selectedPlayerId: string,
    onTimeout: (code: string) => void,
    isAutoPick: boolean = false
  ): { room: RoomState; pickedPlayer: Player; isComplete: boolean } {
    const room = this.requireRoom(roomCode);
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
    const team = room.teams[`team_${currentCaptain.teamIndex}`];
    if (team) {
      pickedPlayer.status = 'PICKED';
      pickedPlayer.teamId = team.id;
      pickedPlayer.teamColor = resolveTeamColor(room.config, currentCaptain.teamIndex - 1);
      pickedPlayer.pickedAt = new Date();
      team.players.push(pickedPlayer);
      team.totalScore =
        Math.round(team.players.reduce((sum: number, p: Player) => sum + p.score, 0) * 10) / 10;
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

    if (nextTurn.isFinished || room.availablePlayerIds.length === 0) {
      this.finishDraft(roomCode, room);
      return { room, pickedPlayer, isComplete: true };
    }

    room.draftState.currentStepIndex = nextTurn.stepIndex;
    room.draftState.currentCaptainIndex = nextTurn.captainIndex;
    room.draftState.currentTurnCaptainId = room.captains[nextTurn.captainIndex].playerId;
    room.draftState.picksRemainingInStep = nextTurn.picksLeft;
    room.draftState.turnDeadlineMs =
      room.config.turnTimeout && room.config.turnTimeout > 0
        ? Date.now() + room.config.turnTimeout * 1000
        : 0;

    this.armTurnTimer(room, onTimeout);
    this.roomStore.saveRoom(room);
    this.ensureOfflineCaptainFallback(roomCode, onTimeout);
    return { room, pickedPlayer, isComplete: false };
  }

  public autoPick(
    roomCode: string,
    onTimeout: (code: string) => void
  ): { room: RoomState; pickedPlayer?: Player; isComplete: boolean } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room || room.status !== 'DRAFTING' || !room.draftState) {
      return { room: room as RoomState, isComplete: false };
    }

    if (room.availablePlayerIds.length === 0) {
      this.finishDraft(roomCode, room);
      return { room, isComplete: true };
    }

    TimerManager.getInstance().clearTurnTimer(roomCode);
    // Điểm thấp là mạnh: auto-pick lấy người mạnh nhất còn lại, không phải điểm cao nhất.
    const availablePlayers = room.allPlayers
      .filter((p) => room.availablePlayerIds.includes(p.id))
      .sort((a, b) => (a.score ?? 0) - (b.score ?? 0));

    return this.makePick(roomCode, room.draftState.currentTurnCaptainId, availablePlayers[0].id, onTimeout, true);
  }

  /** Kết thúc draft: chốt đội hình, lưu RAM và ghi Mongo (lỗi ghi không được làm sập lượt chơi). */
  private finishDraft(roomCode: string, room: RoomState): void {
    if (!room.draftState) return;
    room.status = 'FINISHED';
    TimerManager.getInstance().clearTurnTimer(roomCode);
    const summary = calculateMatchBalance(room.teams);
    summary.draftHistory = [...room.draftState.history];
    room.matchSummary = summary;
    this.roomStore.saveRoom(room);

    mongoStore.saveRoomWhenFinished(room).catch((err) => {
      console.error('Failed to persist finished room to MongoDB:', err);
    });
  }

  // Khi turnTimeout = 0 mà captain đang tới lượt mất kết nối, draft sẽ treo vô hạn.
  // Hẹn 15s auto-pick; nếu captain vào lại hoặc lượt đã đổi thì bỏ qua.
  public ensureOfflineCaptainFallback(roomCode: string, onTimeout: (code: string) => void): void {
    const room = this.roomStore.getRoom(roomCode);
    if (!room || room.status !== 'DRAFTING' || !room.draftState) return;
    if (room.config.turnTimeout && room.config.turnTimeout > 0) return;

    const offlineCaptainId = room.draftState.currentTurnCaptainId;
    if (!offlineCaptainId || this.roomStore.isPlayerConnected(offlineCaptainId)) return;

    TimerManager.getInstance().setTurnTimer(roomCode, OFFLINE_CAPTAIN_AUTOPICK_SECONDS, (code) => {
      const current = this.roomStore.getRoom(code);
      if (!current || current.status !== 'DRAFTING' || !current.draftState) return;
      if (current.draftState.currentTurnCaptainId !== offlineCaptainId) return;
      if (this.roomStore.isPlayerConnected(offlineCaptainId)) return;
      onTimeout(code);
    });
  }

  public lockBets(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'chốt kèo');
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
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'đặt lại phòng');
    if (room.status !== 'FINISHED') throw new Error('Chỉ có thể đặt lại phòng sau khi trận đấu kết thúc');

    const newRoom: RoomState = {
      code: this.generateRoomCode(),
      // Giữ nguyên player id/host id để token phiên cũ vẫn dùng được khi rejoin
      hostId: room.hostId,
      hostDisplayName: room.hostDisplayName,
      status: 'WAITING',
      config: cloneConfig(room.config),
      allPlayers: room.allPlayers.map((player) => ({
        id: player.id,
        userId: player.userId,
        displayName: player.displayName,
        score: player.score,
        gameId: player.gameId,
        avatarUrl: player.avatarUrl,
        isManual: player.isManual,
        status: 'IN_WAITING',
        socketId: player.socketId,
        isSurePick: false,
      })),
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
    return this.detach(roomCode, playerId);
  }

  public handlePlayerDisconnect(
    roomCode: string,
    playerId: string
  ): { room: RoomState | null; removed: boolean } {
    return this.detach(roomCode, playerId);
  }

  private detach(roomCode: string, playerId: string): { room: RoomState | null; removed: boolean } {
    const room = this.roomStore.getRoom(roomCode);
    if (!room) return { room: null, removed: false };

    if (!removePlayerFromRoom(room, playerId)) return { room, removed: false };

    this.roomStore.clearPlayerToken(playerId);
    // Chỉ còn người thêm thủ công thì phòng không còn ai điều khiển được nữa.
    if (!room.allPlayers.some((player) => !player.isManual)) {
      room.allPlayers.forEach((player) => this.roomStore.clearPlayerToken(player.id));
      TimerManager.getInstance().clearTurnTimer(roomCode);
      this.roomStore.deleteRoom(roomCode);
      return { room: null, removed: true };
    }

    this.roomStore.saveRoom(room);
    return { room, removed: true };
  }
}
