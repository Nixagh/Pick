import {
  calculateMatchBalance,
  checkTypingAnswer,
  type ClanRollResult,
  getMiniGameDefinition,
  pickWeightedTeamFormat,
  Player,
  type PlayerCosmetics,
  type MiniGameProgressEntry,
  type MiniGameRecord,
  resolveNextTurn,
  resolveLossStreakCount,
  resolveLossStreakRestEnabled,
  resolveTeamColor,
  resolveTeamName,
  RoomConfig,
  RoomState,
} from '@banpick/shared';
import { randomInt } from 'crypto';
import { randomUnit } from '../utils/random';
import { v4 as uuidv4 } from 'uuid';
import { mongoStore } from '../store/mongoStore';
import { RoomStore } from '../store/roomStore';
import { ClanRepository } from '../repositories/ClanRepository';
import { TimerManager } from './timerManager';
import {
  applyResolvedFormatLocks,
  applyTeamFormatConstraints,
  buildInitialConfig,
  cloneConfig,
  makeRoomCode,
  mergeConfig,
  resolveClanPickModeForFormat,
} from './room/config';
import {
  detachPlayer as removePlayerFromRoom,
  normalizeScore,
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
import { refreshRoomTiers } from './room/tiers';
import { applyPosterToRoom, normalizePoster } from './room/poster';
import { roomPresetService } from './roomPresetService';
import {
  getPlayerSelectionPreview,
  selectTopPlayersWithHistory,
} from './room/playerSelection';
import { lockRankingRound, saveRankingDraft, unlockRankingRound } from './room/ranking';
import { applyAutoAssignedTeams } from './room/autoTeams';
import { syncMmrForPlayers } from './leaderboard';
import {
  clampMiniGameProgress,
  compareMiniGameSubmissions,
  computeAutoScore,
  createMiniGameState,
  pickMiniGameDefinition,
} from './room/minigame';
import { invalidateLeaderboardSourceCache } from './leaderboard/sourceCache';
import { cosmeticRewardService } from './cosmetics/rewardService';
import * as hostAccess from './room/access';
import { emitDataChanged } from './dataEvents';
import { badgeService } from './badges/badgeService';

const OFFLINE_CAPTAIN_AUTOPICK_SECONDS = 15;
/** EACH_PICK có thể tạo nhiều phiên mỗi trận; chỉ giữ các phiên gần nhất để lịch sử không phình. */
const MINIGAME_HISTORY_LIMIT = 40;
const clanRepository = new ClanRepository();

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
    if (!hostAccess.canActAsHost(room, hostPlayerId)) {
      throw new Error(`Chỉ có Host mới có quyền ${action}`);
    }
  }

  public createRoom(
    host: {
      id?: string;
      displayName: string;
      score?: number;
      avatarUrl?: string;
      gameId?: string;
      cosmetics?: PlayerCosmetics;
    },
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
      cosmetics: host.cosmetics,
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

    refreshRoomTiers(room);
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
    gameId?: string,
    cosmetics?: PlayerCosmetics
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
        if (cosmetics) existingPlayer.cosmetics = cosmetics;
        if (room.hostId === existingPlayer.id) room.hostDisplayName = displayName;
        refreshRoomTiers(room);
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
      cosmetics,
      score: normalizeScore(score),
      gameId: gameId || undefined,
      isManual: false,
      status: 'IN_WAITING',
      socketId,
    };
    const playerToken = uuidv4();
    room.allPlayers.push(player);
    this.roomStore.setPlayerToken(player.id, playerToken);

    refreshRoomTiers(room);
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
    updates: { avatarUrl?: string; surePick?: boolean }
  ): RoomState {
    const room = this.requireRoom(roomCode);

    const target = room.allPlayers.find((player) => player.id === targetPlayerId);
    if (!target) throw new Error('Không tìm thấy người chơi');

    const requester = room.allPlayers.find(
      (player) => player.id === socketId || player.socketId === socketId
    );
    if (!requester) throw new Error('Không tìm thấy người chơi');

    const isHost = hostAccess.canActAsHost(room, requester.id);
    const isSelfUpdate = requester.id === targetPlayerId;
    if (!isHost && !isSelfUpdate) {
      throw new Error('Bạn chỉ được cập nhật hồ sơ của chính mình hoặc phải là Host');
    }

    if (updates.surePick !== undefined) {
      if (!isHost) throw new Error('Chỉ có Host mới được cập nhật Sure Pick');
      if (room.status !== 'WAITING') throw new Error('Chỉ có thể cập nhật Sure Pick khi phòng đang chờ');
      target.isSurePick = updates.surePick;
    }

    if (updates.avatarUrl !== undefined) {
      target.avatarUrl = validateAvatarUrl(updates.avatarUrl);
    }

    if (updates.avatarUrl === undefined && updates.surePick === undefined) {
      throw new Error('Không có thông tin nào để cập nhật');
    }

    syncPlayerSnapshot(room, target);
    this.roomStore.saveRoom(room);
    return room;
  }

  public removePlayer(roomCode: string, hostPlayerId: string, playerId: string): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'xóa người chơi');
    if (room.status !== 'WAITING') throw new Error('Không thể xóa người chơi khi vòng đấu đã bắt đầu');
    if (playerId === room.hostId) throw new Error('Không thể xóa Host khỏi phòng');

    room.allPlayers = room.allPlayers.filter((p) => p.id !== playerId);
    this.roomStore.clearPlayerToken(playerId);
    refreshRoomTiers(room);
    this.roomStore.saveRoom(room);
    return room;
  }

  public updateLobbySelection(
    roomCode: string,
    hostPlayerId: string,
    participantIds: string[]
  ): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'chọn người tham gia');
    if (room.status !== 'WAITING') {
      throw new Error('Chỉ có thể chọn người tham gia khi phòng đang chờ');
    }

    room.lobbyParticipantIds = participantIds.filter((id) =>
      room.allPlayers.some((player) => player.id === id)
    );
    refreshRoomTiers(room);
    this.roomStore.saveRoom(room);
    return room;
  }

  public updateConfig(roomCode: string, hostPlayerId: string, partialConfig: Partial<RoomConfig>): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'chỉnh sửa cấu hình');
    if (room.status !== 'WAITING') {
      throw new Error('Không thể đổi cấu hình vòng đấu khi trận đấu đã diễn ra');
    }
    // Thể thức Ngẫu nhiên đã chốt tự quyết quyền chọn Tộc/Hệ, host không được ghi đè.
    const clanLock = resolveClanPickModeForFormat(room.config.resolvedTeamFormat);
    if (clanLock && partialConfig.clanPickMode && partialConfig.clanPickMode !== clanLock) {
      throw new Error(
        clanLock === 'CAPTAIN_PICK'
          ? 'Thể thức Ngẫu nhiên ra Đội nên đội trưởng chọn Tộc/Hệ, không đổi được'
          : 'Thể thức Ngẫu nhiên ra Đơn/Đôi nên host quay Tộc/Hệ, không đổi được'
      );
    }

    room.config = applyResolvedFormatLocks(
      applyTeamFormatConstraints(mergeConfig(room.config, partialConfig))
    );

    Object.values(room.teams).forEach((team) => {
      team.name = resolveTeamName(room.config, team.teamIndex - 1);
    });

    this.roomStore.saveRoom(room);
    return room;
  }

  /** Host đặt/đổi/xóa poster nền phòng khi phòng còn chờ. */
  public updatePoster(
    roomCode: string,
    hostPlayerId: string,
    posterUrl: unknown,
    posterThumbUrl: unknown
  ): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'đặt poster phòng');
    if (room.status !== 'WAITING') {
      throw new Error('Chỉ có thể đổi poster khi phòng đang chờ');
    }

    const normalized = normalizePoster(posterUrl, posterThumbUrl);
    applyPosterToRoom(room, normalized.posterUrl, normalized.posterThumbUrl);
    room.posterVersion = Date.now();
    this.roomStore.saveRoom(room);
    return room;
  }

  public getPoster(
    roomCode: string
  ): { posterUrl: string; posterThumbUrl?: string; posterVersion?: number } | null {
    const room = this.roomStore.getRoom(roomCode);
    if (!room?.posterUrl) return null;
    return {
      posterUrl: room.posterUrl,
      posterThumbUrl: room.posterThumbUrl,
      posterVersion: room.posterVersion,
    };
  }

  /** Áp preset cấu hình (chỉ field host được phép) khi phòng còn chờ. */
  public async applyPreset(
    roomCode: string,
    hostPlayerId: string,
    presetId: string
  ): Promise<{ room: RoomState; name: string }> {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'áp preset');
    if (room.status !== 'WAITING') {
      throw new Error('Chỉ có thể áp preset khi phòng đang chờ');
    }
    if (typeof presetId !== 'string' || !presetId) {
      throw new Error('Preset không hợp lệ');
    }

    const preset = await roomPresetService.getById(presetId);
    if (!preset) throw new Error('Preset không tồn tại');

    // Preset mang toàn bộ RoomConfig; clone sâu để phòng không dùng chung mảng với bản ghi preset.
    const presetConfig = JSON.parse(JSON.stringify(preset.config)) as Partial<RoomConfig>;
    const mergedConfig = mergeConfig(room.config, presetConfig);
    // Preset legacy không có teamFormat: gỡ thể thức 8 người để tái hiện đúng cấu hình cũ (2/3/4 đội).
    if (!presetConfig.teamFormat) {
      delete (mergedConfig as unknown as Record<string, unknown>).teamFormat;
      delete (mergedConfig as unknown as Record<string, unknown>).resolvedTeamFormat;
    }
    room.config = applyResolvedFormatLocks(applyTeamFormatConstraints(mergedConfig));
    Object.values(room.teams).forEach((team) => {
      team.name = resolveTeamName(room.config, team.teamIndex - 1);
    });
    this.roomStore.saveRoom(room);
    return { room, name: preset.name };
  }

  public async finishClanReroll(
    roomCode: string,
    hostPlayerId: string,
    result: import('@banpick/shared').ClanRollResult | import('@banpick/shared').ClanRollResult[]
  ): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'cập nhật Clan');
    this.assertHostClanFlow(room);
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

  /**
   * Host quay Tộc/Hệ khi phòng ở chế độ HOST_REROLL.
   * Thể thức Ngẫu nhiên đã resolve bắt buộc dùng mapping Đơn/Đôi→Host, Đội→đội trưởng,
   * nên lời gọi sai phía client không thể mở luồng chọn của đội trưởng cho phòng Đơn/Đôi.
   */
  private assertHostClanFlow(room: RoomState): void {
    const locked = resolveClanPickModeForFormat(room.config.resolvedTeamFormat);
    if (!locked || room.config.clanPickMode === locked) return;
    throw new Error(
      locked === 'CAPTAIN_PICK'
        ? 'Thể thức ra Đội: đội trưởng chọn Tộc/Hệ, host không quay được'
        : 'Thể thức ra Đơn/Đôi: host quay và chốt Tộc/Hệ'
    );
  }

  public async rollClanRound(roomCode: string, hostPlayerId: string): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'quay Tộc/Hệ');
    this.assertHostClanFlow(room);
    if (room.status !== 'FINISHED' || !room.matchSummary) {
      throw new Error('Chỉ có thể chọn Tộc/Hệ sau khi trận kết thúc');
    }
    if (room.config.clanPickMode !== 'CAPTAIN_PICK') {
      throw new Error('Chọn Tộc/Hệ bởi đội trưởng chưa được bật trong cấu hình phòng');
    }
    if (!room.betsLocked) {
      throw new Error('Cần chốt kèo trước khi mở Tộc/Hệ');
    }

    const current =
      room.clanDraft ||
      ({
        status: 'ROLLING',
        rounds: [],
        currentRound: 0,
        currentTurnTeamIndex: this.resolveClanFirstTeamIndex(room),
        firstTeamIndex: this.resolveClanFirstTeamIndex(room),
      } as NonNullable<RoomState['clanDraft']>);

    if (current.status === 'PICKING') {
      throw new Error('Đang trong lượt chọn Tộc/Hệ');
    }
    if (current.rounds.length >= 3) {
      room.clanDraft = { ...current, status: 'DONE' };
      this.roomStore.saveRoom(room);
      return room;
    }

    const clans = await clanRepository.findAll();
    const allowDuplicates = room.config.clanPickAllowDuplicates === true;
    const usedIds = new Set(
      current.rounds.flatMap((round) => round.picks.map((pick) => pick.clanId))
    );
    const pool = clans
      .map((clan: any) => String(clan.id))
      .filter((id) => id && (allowDuplicates || !usedIds.has(id)));
    if (pool.length < room.captains.length) {
      throw new Error('Không đủ Tộc/Hệ chưa sử dụng để bắt đầu đợt tiếp theo');
    }

    const nextRound = {
      round: current.rounds.length + 1,
      clanIds: pool,
      picks: [],
    };
    room.clanDraft = {
      ...current,
      status: 'PICKING',
      rounds: [...current.rounds, nextRound],
      currentRound: current.rounds.length,
      currentTurnTeamIndex: current.firstTeamIndex,
    };
    this.roomStore.saveRoom(room);
    return room;
  }

  public async pickClan(
    roomCode: string,
    captainPlayerId: string,
    clanId: string
  ): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    const current = room.clanDraft;
    if (!current || current.status !== 'PICKING') {
      throw new Error('Chưa có lượt chọn Tộc/Hệ');
    }
    const round = current.rounds[current.currentRound];
    if (!round) throw new Error('Không tìm thấy đợt chọn Tộc/Hệ');

    const captain = room.captains.find((entry) => entry.playerId === captainPlayerId);
    if (!captain) throw new Error('Chỉ đội trưởng mới được chọn Tộc/Hệ');
    if (captain.teamIndex - 1 !== current.currentTurnTeamIndex) {
      throw new Error('Chưa đến lượt chọn của đội bạn');
    }
    if (!round.clanIds.includes(clanId)) {
      throw new Error('Tộc/Hệ không nằm trong pool của đợt này');
    }
    const allowDuplicates = room.config.clanPickAllowDuplicates === true;
    if (allowDuplicates) {
      if (round.picks.some((pick) => pick.clanId === clanId)) {
        throw new Error('Tộc/Hệ này đã được đội còn lại chọn trong đợt này');
      }
    } else if (
      current.rounds.some((entry) => entry.picks.some((pick) => pick.clanId === clanId))
    ) {
      throw new Error('Tộc/Hệ này đã được chọn');
    }

    round.picks.push({
      teamIndex: current.currentTurnTeamIndex,
      clanId,
      at: Date.now(),
    });

    if (round.picks.length >= room.captains.length) {
      // Công bố ngay đợt vừa chốt: bảng xếp hạng mở theo từng đợt thay vì chờ đủ 3 đợt.
      room.matchSummary = {
        ...room.matchSummary!,
        clanResults: this.buildClanResults(room, current),
      };
      if (current.rounds.length >= 3) {
        current.status = 'DONE';
        current.finishedAt = Date.now();
      } else {
        const clans = await clanRepository.findAll();
        const allowDuplicates = room.config.clanPickAllowDuplicates === true;
        const usedIds = new Set(
          current.rounds.flatMap((entry) => entry.picks.map((pick) => pick.clanId))
        );
        const remaining = clans
          .map((clan: any) => String(clan.id))
          .filter((id) => id && (allowDuplicates || !usedIds.has(id)));
        if (remaining.length < room.captains.length) {
          current.status = 'DONE';
          current.finishedAt = Date.now();
        } else {
          // Đợt mới chưa có pick nên chưa được đưa vào clanResults (client coi mỗi bản ghi là "đã công bố").
          current.rounds.push({
            round: current.rounds.length + 1,
            clanIds: remaining,
            picks: [],
          });
          current.currentRound = current.rounds.length - 1;
          current.currentTurnTeamIndex = current.firstTeamIndex;
        }
      }
    } else {
      const teamCount = room.captains.length;
      for (let offset = 1; offset <= teamCount; offset += 1) {
        const nextIndex = (current.currentTurnTeamIndex + offset) % teamCount;
        if (!round.picks.some((pick) => pick.teamIndex === nextIndex)) {
          current.currentTurnTeamIndex = nextIndex;
          break;
        }
      }
    }

    room.clanDraft = current;
    this.roomStore.saveRoom(room);
    void mongoStore.saveRoomWhenFinished(room).catch((error) => {
      console.error('Không lưu được kết quả chọn Tộc/Hệ:', error?.message || error);
    });
    return room;
  }

  private resolveClanFirstTeamIndex(room: RoomState): number {
    const teams = room.matchSummary?.teams || [];
    const sorted = [...teams].sort(
      (a, b) => Number(b.totalScore || 0) - Number(a.totalScore || 0)
    );
    return Math.max(0, Number(sorted[0]?.teamIndex || 1) - 1);
  }

  private buildClanResults(
    room: RoomState,
    state: NonNullable<RoomState['clanDraft']>
  ): ClanRollResult[] {
    return state.rounds.map((round) => {
      const teamClanIds = Array.from({ length: room.captains.length }, (_, index) =>
        round.picks.find((pick) => pick.teamIndex === index)?.clanId || ''
      );
      return {
        rollNumber: round.round,
        clanIds: round.clanIds,
        team1ClanId: teamClanIds[0] || '',
        team2ClanId: teamClanIds[1] || '',
        teamClanIds,
        rolledAt: Date.now(),
      };
    });
  }

  public async saveRankedMatch(
    roomCode: string,
    roundNumber: number,
    playerIds: string[],
    actor: string,
    pvpId?: string
  ): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    saveRankingDraft(room, roundNumber, playerIds, actor, { pvpId });
    return this.persistRanking(room);
  }

  public async lockRankedMatch(
    roomCode: string,
    roundNumber: number,
    playerIds: string[],
    actor: string,
    pvpId?: string
  ): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    lockRankingRound(room, roundNumber, playerIds, actor, { pvpId });
    return this.persistRanking(room);
  }

  public async unlockRankedMatch(roomCode: string, roundNumber: number, actor: string): Promise<RoomState> {
    const room = this.requireRoom(roomCode);
    unlockRankingRound(room, roundNumber, actor);
    return this.persistRanking(room);
  }

  /**
   * Host tạm thời cho người trong phòng thao tác thay khi host thật mất kết nối.
   * Quyền chỉ sống trong RAM và tự hết sau TEMP_HOST_TTL_MS, không sửa hostId gốc.
   */
  public claimTempHost(roomCode: string, playerId: string): RoomState {
    const room = this.requireRoom(roomCode);
    hostAccess.claimTempHost(room, playerId);
    this.roomStore.saveRoom(room);
    return room;
  }

  /** Actor để trống là thu hồi từ nguồn đặc quyền (admin), không phải người chơi trong phòng. */
  public releaseTempHost(roomCode: string, actorPlayerId?: string): RoomState {
    const room = this.requireRoom(roomCode);
    hostAccess.releaseTempHost(room, actorPlayerId);
    this.roomStore.saveRoom(room);
    return room;
  }

  /** Nhả quyền khi hết TTL; trả null nếu phòng hoặc quyền đã mất từ trước. */
  public expireTempHost(roomCode: string): RoomState | null {
    const room = this.roomStore.getRoom(roomCode);
    if (!room?.tempHostPlayerId) return null;
    hostAccess.releaseTempHost(room);
    this.roomStore.saveRoom(room);
    return room;
  }

  private async persistRanking(room: RoomState): Promise<RoomState> {
    room.serverTimeMs = Date.now();
    this.roomStore.saveRoom(room);
    await mongoStore.saveRoomWhenFinished(room);
    await this.syncRankingMmr(room);
    if (room.matchSummary?.ranking?.finalizedAt) {
      void cosmeticRewardService
        .grantFinalizedRewards(room)
        .catch((err) => console.error('Không cấp được token thắng/bet:', err));
    }
    invalidateLeaderboardSourceCache();
    void badgeService
      .recalculateAll('ADD_ONLY', 'SYSTEM')
      .then(() => emitDataChanged(['leaderboard', 'history']))
      .catch((err) => {
        console.error('Không tính lại được huy hiệu sau khi chốt ranking:', err);
      });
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

      if (currentRoom.config.teamFormat && candidatePlayers.length < 8) {
        throw new Error('Cần đủ 8 người chơi tham gia quay để bắt đầu thể thức này');
      }
      if (candidatePlayers.length < currentRoom.config.numCaptains) {
        throw new Error(
          `Cần tối thiểu ${currentRoom.config.numCaptains} người chơi tham gia quay số để chọn đội trưởng`
        );
      }

      const { topPlayers, profiles } = await selectTopPlayersWithHistory(currentRoom, candidatePlayers);

      if (currentRoom.config.teamFormat && topPlayers.length !== 8) {
        throw new Error('Cần đủ 8 người hợp lệ để chia đội theo thể thức đã chọn');
      }

      // Ngẫu nhiên: chốt cách chia (8×1 / 4×2 / 2×4) theo % admin rồi khóa quyền chọn Tộc/Hệ.
      if (currentRoom.config.teamFormat === 'RANDOM') {
        const resolved = pickWeightedTeamFormat(currentRoom.config.randomFormatWeights, randomUnit);
        const constrained = applyTeamFormatConstraints({
          ...currentRoom.config,
          teamFormat: resolved,
        });
        currentRoom.config = applyResolvedFormatLocks({ ...constrained, teamFormat: 'RANDOM' });
      }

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
      refreshRoomTiers(currentRoom);

      const spinResult = buildSpinResult(currentRoom, topPlayerIds, candidatePlayers.map((p) => p.id));
      currentRoom.spinState = spinResult
        ? { status: 'RUNNING', startTimeMs: Date.now(), spinResult }
        : undefined;

      this.roomStore.saveRoom(currentRoom);

      if (profiles.length > 0) {
        const eligibleCount = profiles.filter((profile) => profile.eligible).length;
        const weightedCount = profiles.filter((profile) => profile.weight < 1).length;
        const restCount = profiles.filter((profile) => profile.restRequired).length;
        const guaranteedCount = profiles.filter((profile) => profile.guaranteed).length;
        console.log(
          `[SELECTION] room=${currentRoom.code} mode=${currentRoom.config.playerSelectionMode ?? 'UNIFORM'}`
            + ` window=${currentRoom.config.playerSelectionWindowSize ?? 5}`
            + ` policy=${currentRoom.config.playerSelectionFullWindowPolicy ?? 'ALLOW'}`
            + ` zeroGuarantee=${currentRoom.config.playerSelectionZeroGuarantee === true}`
            + ` lossStreakRest=${resolveLossStreakRestEnabled(currentRoom.config) ? resolveLossStreakCount(currentRoom.config) : 'off'}`
            + ` candidates=${candidatePlayers.length} eligible=${eligibleCount}`
            + ` weighted=${weightedCount} resting=${restCount} guaranteed=${guaranteedCount}`
            + ` top=${topPlayerIds.length}`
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
    if (room.minigameHistory?.length) summary.minigames = [...room.minigameHistory];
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


  public startMinigame(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'bắt đầu minigame');
    if (room.status !== 'CAPTAIN_PICK') {
      throw new Error('Chỉ có thể bắt đầu minigame sau khi đã chọn đội trưởng');
    }
    if (!room.config.minigameEnabled) {
      throw new Error('Minigame chưa được bật trong cấu hình phòng');
    }
    if (room.minigame && room.minigame.status === 'RUNNING') {
      throw new Error('Minigame đang diễn ra');
    }

    const definition = pickMiniGameDefinition('FIRST_PICK');
    room.minigame = createMiniGameState(definition, 'FIRST_PICK');
    this.roomStore.saveRoom(room);
    return room;
  }

  private startPickMinigame(room: RoomState): RoomState {
    const definition = pickMiniGameDefinition('PICK');
    room.minigame = createMiniGameState(definition, 'PICK');
    room.status = 'MINIGAME';
    this.roomStore.saveRoom(room);
    return room;
  }

  public continuePickMinigame(roomCode: string, hostPlayerId: string): RoomState {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostPlayerId, 'tiếp tục chọn người');
    if (room.status !== 'MINIGAME' || !room.minigame) {
      throw new Error('Không có minigame đang chờ');
    }
    if (room.minigame.context !== 'PICK' || room.minigame.status !== 'FINISHED') {
      throw new Error('Minigame chưa kết thúc');
    }
    if (!room.draftState || room.draftState.mode !== 'MINIGAME_PICK') {
      throw new Error('Draft chưa sẵn sàng');
    }
    room.status = 'DRAFTING';
    room.draftState.turnDeadlineMs = 0;
    this.roomStore.saveRoom(room);
    return room;
  }

  public submitMinigame(
    roomCode: string,
    playerId: string,
    input: {
      sessionId: string;
      elapsedMs: number;
      score: number;
      answer?: string;
      value?: number;
    }
  ): { room: RoomState; finished: boolean } {
    const room = this.requireRoom(roomCode);
    const game = room.minigame;
    if (!game || game.status !== 'RUNNING') throw new Error('Minigame không còn diễn ra');
    if (game.id !== input.sessionId) throw new Error('Phiên minigame không hợp lệ');

    const captain = room.captains.find((entry) => entry.playerId === playerId);
    if (!captain) throw new Error('Chỉ đội trưởng mới tham gia minigame');
    if (game.submissions.some((entry) => entry.playerId === playerId)) {
      throw new Error('Bạn đã hoàn thành minigame');
    }

    const definition = getMiniGameDefinition(game.game);
    let score = Math.max(
      0,
      Math.min(Math.trunc(Number(input.score) || 0), definition.maxScore)
    );
    if (game.game === 'TYPING') {
      if (!checkTypingAnswer(game.seed, String(input.answer || ''))) {
        throw new Error('Cụm từ chưa chính xác');
      }
      score = 1;
    }

    const elapsedMs = Math.max(
      0,
      Math.min(Number(input.elapsedMs) || 0, game.durationMs + 2_000)
    );
    const falseStart =
      game.game === 'REACTION' &&
      typeof game.greenDelayMs === 'number' &&
      elapsedMs < game.greenDelayMs;

    game.submissions.push({
      playerId,
      teamIndex: captain.teamIndex - 1,
      elapsedMs: falseStart ? game.durationMs : elapsedMs,
      score: falseStart ? 0 : score,
      submittedAt: Date.now(),
    });

    const finalProgress =
      game.game === 'TUG'
        ? score
        : game.game === 'TYPING'
          ? 1
          : game.game === 'STOP_BAR'
            ? Math.max(0, Math.min(Number(input.value) || 0, 100))
            : game.progress?.find((entry) => entry.playerId === playerId)?.value ?? 0;
    game.progress = [
      ...(game.progress || []).filter((entry) => entry.playerId !== playerId),
      {
        playerId,
        teamIndex: captain.teamIndex - 1,
        value: Math.round(finalProgress * 1000) / 1000,
        status: 'DONE',
        updatedAt: Date.now(),
      },
    ];

    const finished = room.captains.every((entry) =>
      game.submissions.some((submission) => submission.playerId === entry.playerId)
    );
    if (finished) this.finishMinigame(roomCode);
    else this.roomStore.saveRoom(room);
    return { room, finished };
  }

  /** Cập nhật tiến độ trực tiếp trong RAM, không ghi Mongo mỗi tick. */
  public updateMinigameProgress(
    roomCode: string,
    playerId: string,
    input: { sessionId: string; value: number }
  ): MiniGameProgressEntry[] {
    const room = this.requireRoom(roomCode);
    const game = room.minigame;
    if (!game || game.status !== 'RUNNING') throw new Error('Minigame không còn diễn ra');
    if (game.id !== input.sessionId) throw new Error('Phiên minigame không hợp lệ');

    const captain = room.captains.find((entry) => entry.playerId === playerId);
    if (!captain) throw new Error('Chỉ đội trưởng mới tham gia minigame');
    if (game.submissions.some((entry) => entry.playerId === playerId)) {
      throw new Error('Bạn đã hoàn thành minigame');
    }

    const definition = getMiniGameDefinition(game.game);
    const value = clampMiniGameProgress(definition, input.value);
    if (value === null) return game.progress || [];

    game.progress = [
      ...(game.progress || []).filter((entry) => entry.playerId !== playerId),
      {
        playerId,
        teamIndex: captain.teamIndex - 1,
        value,
        status: 'PLAYING',
        updatedAt: Date.now(),
      },
    ];
    return game.progress;
  }

  private autoCompleteMinigame(
    room: RoomState,
    game: NonNullable<RoomState['minigame']>
  ): void {
    const definition = getMiniGameDefinition(game.game);
    if (definition.id !== 'TUG' && definition.id !== 'STOP_BAR') return;

    for (const captain of room.captains) {
      if (game.submissions.some((entry) => entry.playerId === captain.playerId)) continue;
      const progress = game.progress?.find((entry) => entry.playerId === captain.playerId);
      const value = progress?.value ?? 0;
      game.submissions.push({
        playerId: captain.playerId,
        teamIndex: captain.teamIndex - 1,
        elapsedMs: game.durationMs,
        score: computeAutoScore(definition, game.seed, value, !!progress),
        submittedAt: Date.now(),
        autoCompleted: true,
      });
      game.progress = [
        ...(game.progress || []).filter((entry) => entry.playerId !== captain.playerId),
        {
          playerId: captain.playerId,
          teamIndex: captain.teamIndex - 1,
          value,
          status: 'DONE',
          updatedAt: Date.now(),
        },
      ];
    }
  }

  public finishMinigame(roomCode: string): RoomState {
    const room = this.requireRoom(roomCode);
    const game = room.minigame;
    if (!game || game.status === 'FINISHED') return room;

    const definition = getMiniGameDefinition(game.game);
    this.autoCompleteMinigame(room, game);
    const sorted = [...game.submissions].sort((a, b) =>
      compareMiniGameSubmissions(definition.ranking, a, b)
    );
    const winner = sorted[0];
    let winnerTeamIndex = winner?.teamIndex;
    let winnerPlayerId = winner?.playerId;
    if (winnerTeamIndex === undefined) {
      const randomCaptain = room.captains[randomInt(0, room.captains.length)];
      winnerTeamIndex = randomCaptain.teamIndex - 1;
      winnerPlayerId = randomCaptain.playerId;
    }
    const winnerIndex = room.captains.findIndex(
      (captain) => captain.playerId === winnerPlayerId
    );
    if (game.context === 'PICK') {
      if (room.draftState && winnerIndex >= 0) {
        room.draftState.currentCaptainIndex = winnerIndex;
        room.draftState.currentTurnCaptainId = room.captains[winnerIndex].playerId;
        room.draftState.picksRemainingInStep = 1;
        room.draftState.turnDeadlineMs = 0;
      }
    } else if (winnerIndex >= 0) {
      // Thể thức "chỉ đầu draft": đội thắng minigame nhường quyền pick trước cho đối thủ.
      const captainCount = room.captains.length;
      room.config.firstPickCaptainIndex =
        captainCount > 1 ? (winnerIndex + 1) % captainCount : winnerIndex;
    }

    const finishedAt = Date.now();
    room.minigame = {
      ...game,
      status: 'FINISHED',
      winnerTeamIndex,
      finishedAt,
    };
    const userIdByPlayerId = new Map(
      room.allPlayers.map((player) => [player.id, player.userId] as const)
    );
    const record: MiniGameRecord = {
      game: game.game,
      context: game.context,
      winnerTeamIndex,
      winnerPlayerId,
      winnerUserId: userIdByPlayerId.get(winnerPlayerId),
      finishedAt,
      entries: sorted.map((submission) => ({
        playerId: submission.playerId,
        userId: userIdByPlayerId.get(submission.playerId),
        teamIndex: submission.teamIndex,
        score: submission.score,
        elapsedMs: submission.elapsedMs,
        ...(submission.autoCompleted ? { autoCompleted: true } : {}),
      })),
    };
    room.minigameHistory = [...(room.minigameHistory || []), record].slice(-MINIGAME_HISTORY_LIMIT);
    this.roomStore.saveRoom(room);
    return room;
  }

  /**
   * Thể thức "chỉ đầu draft": đội thắng minigame chọn pick trước hay nhường cho đối thủ.
   * Mặc định sau finishMinigame là pick sau; đội thắng có thể đổi bất cứ lúc nào trước khi
   * host bắt đầu Ban/Pick, nên ngườiAFK vẫn không làm nghẽn luồng.
   */
  public choosePickOrder(
    roomCode: string,
    playerId: string,
    winnerPicksFirst: boolean
  ): RoomState {
    const room = this.requireRoom(roomCode);
    if (room.status !== 'CAPTAIN_PICK') {
      throw new Error('Chỉ chọn quyền pick sau minigame và trước vòng Ban/Pick');
    }
    const game = room.minigame;
    if (!game || game.context !== 'FIRST_PICK' || game.status !== 'FINISHED') {
      throw new Error('Minigame đầu draft chưa kết thúc');
    }
    const winnerCaptain = room.captains.find(
      (captain) => captain.teamIndex - 1 === game.winnerTeamIndex
    );
    if (!winnerCaptain) throw new Error('Không xác định được đội thắng minigame');
    if (playerId !== winnerCaptain.playerId) {
      throw new Error('Chỉ đội trưởng đội thắng minigame được chọn quyền pick');
    }
    const captainCount = room.captains.length;
    const winnerIndex = room.captains.indexOf(winnerCaptain);
    room.config.firstPickCaptainIndex = winnerPicksFirst
      ? winnerIndex
      : captainCount > 1
        ? (winnerIndex + 1) % captainCount
        : winnerIndex;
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

    // Minigame "chỉ đầu draft" đã quyết thứ tự pick (đội thắng pick sau) nên
    // không cho client ghi đè bằng giá trị cũ nó giữ từ lúc chưa chơi minigame.
    const minigameDecidedOrder =
      room.config.minigameEnabled === true &&
      room.config.minigameMode !== 'EACH_PICK' &&
      room.minigame?.status === 'FINISHED';
    if (typeof firstPickCaptainIndex === 'number' && !minigameDecidedOrder) {
      room.config.firstPickCaptainIndex = firstPickCaptainIndex;
    }

    const firstPickIdx = (room.config.firstPickCaptainIndex || 0) % room.captains.length;
    const hasTimeout = room.config.turnTimeout && room.config.turnTimeout > 0;

    if (room.config.minigameEnabled && room.config.minigameMode === 'EACH_PICK') {
      if (room.captains.length !== 2) {
        throw new Error('Minigame mỗi lượt chỉ hỗ trợ 2 đội');
      }
      const total = room.spinResultPlayerIds.length;
      const base = Math.floor(total / 2);
      const extra = total % 2;
      room.status = 'DRAFTING';
      room.draftState = {
        currentStepIndex: 0,
        currentCaptainIndex: 0,
        currentTurnCaptainId: '',
        picksRemainingInStep: 1,
        turnDeadlineMs: 0,
        firstPickCaptainIndex: firstPickIdx,
        history: [],
        mode: 'MINIGAME_PICK',
        targetSizes: [base + extra, base],
      };
      this.roomStore.saveRoom(room);
      if (room.availablePlayerIds.length === 0) {
        this.finishDraft(roomCode, room);
        return room;
      }
      return this.startPickMinigame(room);
    }

    room.status = 'DRAFTING';
    room.draftState = {
      currentStepIndex: 0,
      currentCaptainIndex: firstPickIdx,
      currentTurnCaptainId: room.captains[firstPickIdx].playerId,
      picksRemainingInStep: room.config.draftPattern[0] || 1,
      turnDeadlineMs: hasTimeout ? Date.now() + room.config.turnTimeout * 1000 : 0,
      firstPickCaptainIndex: firstPickIdx,
      history: [],
      mode: 'PATTERN',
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

    if (room.draftState.mode === 'MINIGAME_PICK') {
      const teamIndex = currentCaptain.teamIndex - 1;
      const target = room.draftState.targetSizes?.[teamIndex] ?? Number.POSITIVE_INFINITY;
      if ((team?.players.length || 0) >= target) {
        this.autoFillRemainingTeams(room);
        this.finishDraft(roomCode, room);
        return { room, pickedPlayer, isComplete: true };
      }
      if (room.availablePlayerIds.length === 0) {
        this.finishDraft(roomCode, room);
        return { room, pickedPlayer, isComplete: true };
      }
      this.startPickMinigame(room);
      return { room, pickedPlayer, isComplete: false };
    }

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

  private autoFillRemainingTeams(room: RoomState): void {
    const targets = room.draftState?.targetSizes || [];
    for (let teamIndex = 0; teamIndex < room.captains.length; teamIndex += 1) {
      const captain = room.captains.find((entry) => entry.teamIndex - 1 === teamIndex);
      const team = room.teams[`team_${teamIndex + 1}`];
      if (!team || !captain) continue;
      const target = targets[teamIndex] ?? Number.POSITIVE_INFINITY;
      while (team.players.length < target && room.availablePlayerIds.length > 0) {
        const playerId = room.availablePlayerIds.shift()!;
        const pickedPlayer = room.allPlayers.find((entry) => entry.id === playerId);
        if (!pickedPlayer) continue;
        pickedPlayer.status = 'PICKED';
        pickedPlayer.teamId = team.id;
        pickedPlayer.teamColor = resolveTeamColor(room.config, teamIndex);
        pickedPlayer.pickedAt = new Date();
        team.players.push(pickedPlayer);
        team.totalScore =
          Math.round(team.players.reduce((sum, entry) => sum + entry.score, 0) * 10) / 10;
        room.draftState?.history.push({
          captainId: captain.playerId,
          pickedPlayerId: pickedPlayer.id,
          pickedPlayerName: pickedPlayer.displayName,
          teamIndex: teamIndex + 1,
          timestamp: Date.now(),
          isAutoPick: true,
        });
      }
    }
  }

  /** Kết thúc draft: chốt đội hình, lưu RAM và ghi Mongo (lỗi ghi không được làm sập lượt chơi). */
  private finishDraft(roomCode: string, room: RoomState): void {
    if (!room.draftState) return;
    room.status = 'FINISHED';
    TimerManager.getInstance().clearTurnTimer(roomCode);
    const summary = calculateMatchBalance(room.teams);
    summary.draftHistory = [...room.draftState.history];
    if (room.minigameHistory?.length) summary.minigames = [...room.minigameHistory];
    room.matchSummary = summary;
    this.roomStore.saveRoom(room);

    mongoStore.saveRoomWhenFinished(room).catch((err) => {
      console.error('Failed to persist finished room to MongoDB:', err);
    });

    void cosmeticRewardService
      .grantParticipation(room)
      .catch((err) => console.error('Không cấp được token tham gia trận:', err));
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
      config: applyTeamFormatConstraints(cloneConfig(room.config)),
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
    refreshRoomTiers(newRoom);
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
    refreshRoomTiers(room);

    this.roomStore.clearPlayerToken(playerId);
    if (room.allPlayers.length === 0) {
      room.allPlayers.forEach((player) => this.roomStore.clearPlayerToken(player.id));
      TimerManager.getInstance().clearTurnTimer(roomCode);
      this.roomStore.deleteRoom(roomCode);
      return { room: null, removed: true };
    }

    this.roomStore.saveRoom(room);
    return { room, removed: true };
  }
}
