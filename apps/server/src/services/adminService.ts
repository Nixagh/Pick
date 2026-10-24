import { RankedMatch, RankedTeamResult, SeriesPlayerResult, SeriesRanking, SeriesTeamResult } from '@banpick/shared';
import { UserRepository } from '../repositories/UserRepository';
import { RoomRepository } from '../repositories/RoomRepository';
import { SharePointFetcher } from '../utils/sharepointFetcher';
import { findBestNameMatch } from '../utils/excelParser';
import { normalizePlayerName } from '../utils/playerName';

export class AdminService {
  private userRepository = new UserRepository();
  private roomRepository = new RoomRepository();
  private sharePointFetcher = new SharePointFetcher();

  /**
   * Get the SharePoint fetcher (for use in other services)
   */
  public getSharePointFetcher(): SharePointFetcher {
    return this.sharePointFetcher;
  }

  /**
   * Sync points from Excel file
   * 
   * @param excelUrl URL to SharePoint Excel file
   * @param namesToSync Optional array of specific names to sync. If not provided, syncs all names from Excel
   * @returns Sync result with processed/updated/notFound counts
   */
  public async syncPointsFromExcel(excelUrl: string, namesToSync?: string[]): Promise<any> {
    // Step 1: Fetch and parse Excel
    const excelData = await this.sharePointFetcher.fetchAndParseExcel(excelUrl);
    
    // Step 2: Filter if namesToSync is provided
    const normalizedNamesToSync = namesToSync?.map(normalizePlayerName).filter(Boolean) ?? [];
    const playersToSync = normalizedNamesToSync.length > 0
      ? excelData.filter(item => normalizedNamesToSync.includes(normalizePlayerName(item.name)))
      : excelData;
    
    // Step 3: Get all users from DB for matching
    const allUsers = await this.userRepository.findAll();
    const dbUsers = allUsers.map(u => ({ displayName: u.displayName, id: u.externalId }));
    
    // Step 4: Process each player from Excel
    const processed: string[] = [];
    const updated: string[] = [];
    const notFoundNames: string[] = [];
    
    for (const excelItem of playersToSync) {
      processed.push(excelItem.name);
      
      // Try to find matching user
      const match = findBestNameMatch(excelItem.name, dbUsers);
      
      if (match) {
        // Update user score - use Excel score if available, otherwise use existing score from DB
        const existingUser = allUsers.find(u => u.externalId === match.player.id);
        const existingScore = existingUser ? existingUser.score : 15;
        await this.userRepository.updateScore(match.player.id, excelItem.score ?? existingScore);
        updated.push(excelItem.name);
      } else {
        notFoundNames.push(excelItem.name);
      }
    }
    
    return {
      success: true,
      processed: processed.length,
      updated: updated.length,
      notFound: notFoundNames.length,
      notFoundNames,
      processedNames: processed,
      updatedNames: updated,
    };
  }

  public async getAllUsers(): Promise<any[]> {
    return await this.userRepository.findAll();
  }

  public async getUsersPaginated(
    page: number,
    limit: number,
    search?: string,
    type: 'new' | 'legacy' | 'all' = 'all'
  ): Promise<{ users: any[]; total: number }> {
    return await this.userRepository.findPaginated(page, limit, search, type);
  }

  public async resetLegacyLink(userId: string): Promise<boolean> {
    return await this.userRepository.resetLegacyLink(userId);
  }

  public async updateUserScore(userId: string, score: number): Promise<any | null> {
    return await this.userRepository.updateScore(userId, score);
  }

  public async updateManualRanking(
    userId: string,
    input: { wins: number; losses: number; draws: number; points: number[] }
  ): Promise<any | null> {
    return await this.userRepository.setManualRanking(userId, input);
  }

  public async clearManualRanking(userId: string): Promise<any | null> {
    return await this.userRepository.clearManualRanking(userId);
  }

  public async updateHistoricalRanking(
    roomId: string,
    roundNumber: number,
    playerIds: string[],
    actor = 'ADMIN'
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
    const match: RankedMatch = {
      roundNumber,
      status: 'LOCKED',
      entries,
      teamResults: matchTeamResults,
      winningTeamId: winners.length === 1 ? winners[0].teamId : null,
      enteredBy: actor,
      updatedAt: now,
      lockedAt: now,
    };

    const ranking: SeriesRanking = { matches: [] };
    if (summary.ranking && Array.isArray(summary.ranking.matches)) {
      ranking.matches = [...summary.ranking.matches];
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

      ranking.finalizedAt = now;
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
    return ranking;
  }

  public async deleteUser(userId: string): Promise<boolean> {
    return await this.userRepository.deleteUser(userId);
  }
}