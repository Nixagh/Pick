import {
  BET_OVERRIDE_NOTE_LIMIT,
  BetOutcomeOverride,
  RankedMatch,
  RankedTeamResult,
  RoomState,
  SeriesPlayerResult,
  SeriesRanking,
  SeriesTeamResult,
} from '@banpick/shared';
import { UserRepository } from '../repositories/UserRepository';
import { RoomRepository } from '../repositories/RoomRepository';
import { syncMmrForPlayers } from './leaderboard';
import { invalidateLeaderboardSourceCache } from './leaderboard/sourceCache';
import { badgeService } from './badges/badgeService';
import { cosmeticRewardService } from './cosmetics/rewardService';
import { emitDataChanged } from './dataEvents';
import type { DataScope } from '@banpick/shared';
import { HttpError } from '../utils/httpError';
import { GAME_ID_TAKEN_MESSAGE, isDuplicateGameIdError } from '../utils/gameId';
import { OfflineMatchDto } from '../dtos/offlineMatch';
import { normalizeRankingPvpId } from './room/ranking';
import {
  buildOfflineRoom,
  makeOfflineCodeSuffix,
  OfflineAccountSnapshot,
} from './offlineMatch';

export class AdminService {
  private userRepository = new UserRepository();
  private roomRepository = new RoomRepository();

  public async getUsersPaginated(
    page: number,
    limit: number,
    search?: string
  ): Promise<{ users: any[]; total: number }> {
    return await this.userRepository.findPaginated(page, limit, search);
  }

  public async updateUser(
    userId: string,
    updates: { score?: number; gameId?: string | null }
  ): Promise<any | null> {
    try {
      const result = await this.userRepository.updateAuthProfile(userId, updates);
      if (result) {
        invalidateLeaderboardSourceCache();
        this.scheduleBadgeRecalc();
      }
      return result;
    } catch (err) {
      if (isDuplicateGameIdError(err)) {
        throw new HttpError(GAME_ID_TAKEN_MESSAGE, 409, 'GAME_ID_TAKEN');
      }
      throw err;
    }
  }

  public async updateManualRanking(
    userId: string,
    input: { wins: number; losses: number; draws: number; points: number[] }
  ): Promise<any | null> {
    const user = await this.userRepository.setManualRanking(userId, input);
    await this.resyncMmr(userId);
    return user;
  }

  public async clearManualRanking(userId: string): Promise<any | null> {
    const user = await this.userRepository.clearManualRanking(userId);
    await this.resyncMmr(userId);
    return user;
  }

  /** Điểm nhập tay cũng nằm trong cửa sổ 5 trận nên MMR phải tính lại theo. */
  private async resyncMmr(userId: string): Promise<void> {
    try {
      await syncMmrForPlayers([userId]);
    } catch (err) {
      console.error('Không đồng bộ được MMR sau khi chỉnh điểm thủ công:', err);
    }
    invalidateLeaderboardSourceCache();
    this.scheduleBadgeRecalc();
  }

  private scheduleBadgeRecalc(
    scopes: DataScope[] = ['leaderboard', 'history', 'account'],
    mode: 'ADD_ONLY' | 'SYNC' = 'ADD_ONLY'
  ): void {
    void badgeService
      .recalculateAll(mode, 'SYSTEM')
      .then(() => emitDataChanged(scopes))
      .catch((err) => {
        console.error('Không tính lại được huy hiệu sau thao tác admin:', err);
      });
  }

  /**
   * Trận chỉnh từ history editor không đi qua persistRanking nên dễ thiếu token tham gia/thắng/bet.
   * Dedupe key theo roomCode làm cho việc gọi lại nhiều lần vẫn vô hại với trận Host đã chốt trước đó.
   */
  private async settleRewards(room: any, ranking: SeriesRanking): Promise<void> {
    const settled: RoomState = { ...room, matchSummary: { ...(room?.matchSummary || {}), ranking } };
    try {
      const participation = await cosmeticRewardService.grantParticipation(settled);
      const { winners, bettors } = await cosmeticRewardService.grantFinalizedRewards(settled);
      if (participation + winners + bettors > 0) {
        console.log(
          `[rewards] Cấp token qua admin cho trận ${settled.code}: ${participation} tham gia, ${winners} thắng, ${bettors} bet`
        );
      }
    } catch (err) {
      console.error('Không cấp được token sau khi admin chỉnh xếp hạng:', err);
    }
  }

  public async updateHistoricalRanking(
    roomId: string,
    roundNumber: number,
    playerIds: string[],
    actor = 'ADMIN',
    options: { pvpId?: string | null } = {}
  ): Promise<SeriesRanking> {
    if (!Number.isInteger(roundNumber) || roundNumber < 1 || roundNumber > 3) {
      throw new Error('Đợt xếp hạng không hợp lệ');
    }
    if (!Array.isArray(playerIds) || playerIds.some((id) => typeof id !== 'string')) {
      throw new Error('Danh sách xếp hạng không hợp lệ');
    }

    const room = await this.roomRepository.findFinishedRoomById(roomId);
    if (!room) throw new Error('Không tìm thấy trận đấu đã lưu');
    if (room.status !== 'FINISHED' || !room.matchSummary) {
      throw new Error('Chỉ có thể xếp hạng trận đã kết thúc');
    }

    const summary = room.matchSummary;
    const previousRanking = summary.ranking;
    const previousLockedMatch = previousRanking?.matches?.find(
      (match: any) => match.roundNumber === roundNumber && match.status === 'LOCKED'
    );
    const finishedAt = Number(summary.finishedAt);
    const baseTimestamp =
      Number(previousLockedMatch?.lockedAt) > 0
        ? Number(previousLockedMatch?.lockedAt)
        : Number.isFinite(finishedAt) && finishedAt > 0
          ? finishedAt
          : Date.now();
    const teams: any[] = Array.isArray(summary.teams) ? summary.teams : [];
    const poolById = new Map<
      string,
      { id: string; userId?: string; displayName: string; avatarUrl?: string; teamId?: string }
    >();
    teams.forEach((team: any) => {
      (team?.players || []).forEach((player: any) => {
        if (!player?.id || poolById.has(player.id)) return;
        poolById.set(player.id, {
          id: player.id,
          userId: player.userId,
          displayName: player.displayName || 'Người chơi',
          avatarUrl: player.avatarUrl,
          teamId: player.teamId || team?.id,
        });
      });
    });

    const pool = Array.from(poolById.values());
    if (pool.length === 0) throw new Error('Trận đấu không có đội hình để xếp hạng');
    if (playerIds.length !== pool.length) {
      throw new Error(`Cần xếp hạng đủ ${pool.length} người chơi`);
    }
    const seen = new Set<string>();
    for (const playerId of playerIds) {
      if (!poolById.has(playerId)) throw new Error('Có người chơi không thuộc đội hình');
      if (seen.has(playerId)) throw new Error('Danh sách xếp hạng bị trùng người chơi');
      seen.add(playerId);
    }

    const entries = playerIds.map((playerId, index) => {
      const player = poolById.get(playerId)!;
      return {
        playerId,
        userId: player.userId,
        displayName: player.displayName,
        avatarUrl: player.avatarUrl,
        teamId: player.teamId,
        placement: index + 1,
      };
    });

    const teamPointMap = new Map<string, number>();
    entries.forEach((entry) => {
      if (!entry.teamId) return;
      teamPointMap.set(entry.teamId, (teamPointMap.get(entry.teamId) || 0) + entry.placement);
    });

    const matchTeamResults: RankedTeamResult[] = teams.map((team: any) => ({
      teamId: team.id,
      teamName: team.name,
      totalPoints: teamPointMap.get(team.id) || 0,
      rank: 0,
      result: 'DRAW',
    }));

    if (matchTeamResults.length > 0) {
      const totals = matchTeamResults.map((team) => team.totalPoints);
      const minPoints = Math.min(...totals);
      const maxPoints = Math.max(...totals);
      const allEqual = totals.every((total) => total === totals[0]);

      const sorted = [...matchTeamResults].sort((a, b) => a.totalPoints - b.totalPoints);
      let previousPoints: number | null = null;
      let currentRank = 0;
      sorted.forEach((team, index) => {
        if (previousPoints === null || team.totalPoints !== previousPoints) {
          currentRank = index + 1;
          previousPoints = team.totalPoints;
        }
        team.rank = currentRank;
      });

      matchTeamResults.forEach((team) => {
        if (allEqual) team.result = 'DRAW';
        else if (team.totalPoints === minPoints) team.result = 'WIN';
        else if (team.totalPoints === maxPoints) team.result = 'LOSS';
        else team.result = 'DRAW';
      });
    }

    const winners = matchTeamResults.filter((team) => team.result === 'WIN');
    const now = Date.now();
    // pvpId: không gửi field = giữ giá trị cũ; gửi chuỗi rỗng/null = xoá; chuỗi hợp lệ = đặt mới.
    const previousMatch = Array.isArray(previousRanking?.matches)
      ? (previousRanking!.matches as any[]).find((item) => item?.roundNumber === roundNumber)
      : undefined;
    let pvpId: string | undefined;
    if (options.pvpId === undefined) {
      pvpId = typeof previousMatch?.pvpId === 'string' && previousMatch.pvpId ? previousMatch.pvpId : undefined;
    } else if (options.pvpId === null || String(options.pvpId).trim() === '') {
      pvpId = undefined;
    } else {
      pvpId = normalizeRankingPvpId(options.pvpId);
    }
    const match: RankedMatch = {
      roundNumber,
      status: 'LOCKED',
      entries,
      teamResults: matchTeamResults,
      winningTeamId: winners.length === 1 ? winners[0].teamId : null,
      ...(pvpId ? { pvpId } : {}),
      enteredBy: actor,
      updatedAt: now,
      lockedAt: baseTimestamp,
    };

    const ranking: SeriesRanking = { matches: [] };
    if (previousRanking && Array.isArray(previousRanking.matches)) {
      ranking.matches = [...previousRanking.matches];
    }
    ranking.matches = [...ranking.matches.filter((item) => item.roundNumber !== roundNumber), match]
      .sort((a, b) => a.roundNumber - b.roundNumber);

    const allRoundsLocked =
      ranking.matches.length === 3 &&
      [1, 2, 3].every((round) =>
        ranking.matches.some((item) => item.roundNumber === round && item.status === 'LOCKED')
      );

    if (allRoundsLocked) {
      const playerResults: SeriesPlayerResult[] = pool.map((player) => ({
        playerId: player.id,
        userId: player.userId,
        displayName: player.displayName,
        avatarUrl: player.avatarUrl,
        teamId: player.teamId,
        totalPoints: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        matchesPlayed: 0,
      }));
      const playerById = new Map(playerResults.map((player) => [player.playerId, player]));

      const seriesTeamResults: SeriesTeamResult[] = teams.map((team: any) => ({
        teamId: team.id,
        teamName: team.name,
        totalPoints: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        rank: 0,
      }));
      const teamById = new Map(seriesTeamResults.map((team) => [team.teamId, team]));

      ranking.matches.forEach((playedMatch) => {
        const resultByTeam = new Map(playedMatch.teamResults.map((team) => [team.teamId, team.result]));

        playedMatch.entries.forEach((entry) => {
          const player = playerById.get(entry.playerId);
          if (!player) return;
          player.totalPoints += entry.placement;
          player.matchesPlayed += 1;
          const result = entry.teamId ? resultByTeam.get(entry.teamId) : undefined;
          if (result === 'WIN') player.wins += 1;
          else if (result === 'LOSS') player.losses += 1;
          else if (result === 'DRAW') player.draws += 1;
        });

        playedMatch.teamResults.forEach((teamResult) => {
          const team = teamById.get(teamResult.teamId);
          if (!team) return;
          team.totalPoints += teamResult.totalPoints;
          if (teamResult.result === 'WIN') team.wins += 1;
          else if (teamResult.result === 'LOSS') team.losses += 1;
          else team.draws += 1;
        });
      });

      const sortedTeams = [...seriesTeamResults].sort(
        (a, b) => a.totalPoints - b.totalPoints || b.wins - a.wins || a.teamName.localeCompare(b.teamName)
      );
      let previousPoints: number | null = null;
      let currentRank = 0;
      sortedTeams.forEach((team, index) => {
        if (previousPoints === null || team.totalPoints !== previousPoints) {
          currentRank = index + 1;
          previousPoints = team.totalPoints;
        }
        team.rank = currentRank;
      });

      playerResults.sort(
        (a, b) =>
          a.totalPoints - b.totalPoints || b.wins - a.wins || a.displayName.localeCompare(b.displayName)
      );

      const minPoints = Math.min(...seriesTeamResults.map((team) => team.totalPoints));
      const seriesWinners = seriesTeamResults.filter((team) => team.totalPoints === minPoints);

      const previousFinalizedAt = Number(previousRanking?.finalizedAt);
      ranking.finalizedAt = previousFinalizedAt > 0 ? previousFinalizedAt : baseTimestamp;
      ranking.playerResults = playerResults;
      ranking.teamResults = seriesTeamResults;
      ranking.winningTeamId = seriesWinners.length === 1 ? seriesWinners[0].teamId : null;
    } else {
      ranking.finalizedAt = undefined;
      ranking.playerResults = undefined;
      ranking.teamResults = undefined;
      ranking.winningTeamId = undefined;
    }

    const saved = await this.roomRepository.updateRanking(roomId, ranking);
    if (!saved) throw new Error('Không thể lưu kết quả xếp hạng');

    await this.settleRewards(room, ranking);

    try {
      await syncMmrForPlayers(pool.map((player) => player.userId));
    } catch (err) {
      console.error('Không đồng bộ được MMR sau khi chỉnh xếp hạng:', err);
    }
    invalidateLeaderboardSourceCache();
    this.scheduleBadgeRecalc();

    return ranking;
  }

  /**
   * Admin tuyên bố lại đội thắng kèo của một trận đã chốt. Mọi màn đọc kèo đều đi qua
   * `settlementFromSeries` nên lịch sử, huy hiệu, token và bảng chia tiền cùng theo kết luận mới.
   */
  public async setHistoricalBetOverride(
    roomId: string,
    input: { winningTeamIds?: unknown; note?: unknown },
    actor = 'ADMIN'
  ): Promise<{
    ranking: SeriesRanking;
    override: BetOutcomeOverride | null;
    rewards: { granted: number; revoked: number };
  }> {
    const room = await this.roomRepository.findFinishedRoomById(roomId);
    if (!room) throw new HttpError('Không tìm thấy trận đấu đã lưu', 404);
    if (room.status !== 'FINISHED' || !room.matchSummary) {
      throw new HttpError('Chỉ sửa được kèo của trận đã kết thúc', 400);
    }

    const ranking: SeriesRanking = room.matchSummary.ranking;
    const teamResults: SeriesTeamResult[] = Array.isArray(ranking?.teamResults) ? ranking.teamResults : [];
    if (!ranking?.finalizedAt || teamResults.length === 0) {
      throw new HttpError('Trận chưa chốt xếp hạng nên chưa có kèo để sửa', 400);
    }

    const rawIds = input.winningTeamIds;
    if (rawIds !== null && !Array.isArray(rawIds)) {
      throw new HttpError('winningTeamIds phải là mảng đội, hoặc null để bỏ sửa', 400);
    }

    let override: BetOutcomeOverride | null = null;
    if (Array.isArray(rawIds)) {
      const picked = [...new Set(rawIds.map((teamId) => String(teamId).trim()))].filter(Boolean);
      const known = new Set(teamResults.map((team) => String(team.teamId)));
      const unknown = picked.filter((teamId) => !known.has(teamId));
      if (unknown.length > 0) {
        throw new HttpError(`Đội không thuộc trận này: ${unknown.join(', ')}`, 400);
      }
      const note = typeof input.note === 'string' ? input.note.replace(/\s+/g, ' ').trim() : '';
      override = {
        winningTeamIds: picked,
        ...(note ? { note: note.slice(0, BET_OVERRIDE_NOTE_LIMIT) } : {}),
        updatedBy: actor,
        updatedAt: Date.now(),
      };
    }

    if (override) ranking.betOverride = override;
    else delete ranking.betOverride;

    const saved = await this.roomRepository.updateRanking(roomId, ranking);
    if (!saved) throw new Error('Không lưu được kèo đã sửa');

    const rewards = await cosmeticRewardService.reconcileBetWinRewards(room, actor);
    console.log(
      `[bet-override] ${String(room.code).toUpperCase()} thắng kèo = ${
        override ? `[${override.winningTeamIds.join(', ')}]` : 'theo luật'
      } · token cấp ${rewards.granted}, thu ${rewards.revoked}`
    );

    // Kèo đổi thì huy hiệu hoạt động đổi theo; SYNC để thu cả những huy hiệu kèo đã cấp nhầm trước đó.
    invalidateLeaderboardSourceCache();
    this.scheduleBadgeRecalc(['leaderboard', 'history', 'account', 'cosmetics'], 'SYNC');

    return { ranking, override, rewards };
  }

  public async createOfflineMatch(input: OfflineMatchDto): Promise<{ room: any; code: string }> {
    const userIds = input.teams
      .flatMap((team) => team.players.map((player) => player.userId))
      .filter((id): id is string => !!id);
    const accounts = await this.userRepository.findByIds(userIds);
    const accountsById = new Map<string, OfflineAccountSnapshot>(
      accounts.map((account) => [
        String(account.id),
        {
          id: String(account.id),
          displayName: account.displayName,
          score: account.score,
          avatarUrl: account.avatarUrl,
          gameId: account.gameId,
        },
      ])
    );

    let code = input.code;
    if (code) {
      if (await this.roomRepository.codeExists(code)) {
        throw new HttpError('Mã trận đã tồn tại, hãy chọn mã khác', 409, 'CODE_TAKEN');
      }
    } else {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const candidate = `OFF${makeOfflineCodeSuffix()}`;
        if (!(await this.roomRepository.codeExists(candidate))) {
          code = candidate;
          break;
        }
      }
      if (!code) throw new Error('Không tạo được mã trận, hãy thử lại');
    }

    const playedAt = input.playedAt || Date.now();
    const room = buildOfflineRoom(
      {
        code,
        hostId: 'ADMIN',
        hostName: input.hostDisplayName || 'Admin',
        playedAt,
        teams: input.teams,
        bets: input.bets,
        clanResults: input.clanResults,
        ranking: input.ranking,
      },
      accountsById
    );

    await this.roomRepository.saveFinishedRoom(room);

    try {
      await syncMmrForPlayers(userIds);
    } catch (err) {
      console.error('Không đồng bộ được MMR sau khi nhập trận offline:', err);
    }
    invalidateLeaderboardSourceCache();
    this.scheduleBadgeRecalc();

    const saved = await this.roomRepository.findFinishedRoomById(code);
    return { room: saved || room, code };
  }

  public async deleteUser(userId: string): Promise<boolean> {
    const deleted = await this.userRepository.deleteUser(userId);
    if (deleted) {
      invalidateLeaderboardSourceCache();
      this.scheduleBadgeRecalc();
    }
    return deleted;
  }
}