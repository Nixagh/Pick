import { RankedMatch, SeriesRanking, SeriesTeamResult } from '@banpick/shared';
import { normalizePlayerName } from '../../utils/playerName';
import { SeriesRecord, SeriesResult } from './types';

const resolveSeriesResult = (
  teamId: string | undefined,
  winningTeamId: string | null | undefined,
  teamResults?: SeriesTeamResult[]
): SeriesResult => {
  if (!teamId) return null;
  if (typeof winningTeamId === 'string') {
    return teamId === winningTeamId ? 'WIN' : 'LOSS';
  }
  if (winningTeamId === null) return 'DRAW';
  if (Array.isArray(teamResults) && teamResults.length > 0) {
    const totals = teamResults.map((team) => Number(team.totalPoints) || 0);
    const minPoints = Math.min(...totals);
    const winners = teamResults.filter((team) => (Number(team.totalPoints) || 0) === minPoints);
    if (winners.length === 1) return teamId === winners[0].teamId ? 'WIN' : 'LOSS';
    return 'DRAW';
  }
  return null;
};

interface SeriesPlayerAggregate {
  playerId?: string;
  userId?: string;
  displayName: string;
  avatarUrl?: string;
  teamId?: string;
  points: number;
  rounds: number;
}

const aggregateLockedRounds = (lockedMatches: RankedMatch[]): Map<string, SeriesPlayerAggregate> => {
  const players = new Map<string, SeriesPlayerAggregate>();

  for (const match of lockedMatches) {
    for (const entry of match.entries) {
      const playerKey = entry.playerId || normalizePlayerName(entry.displayName);
      if (!playerKey) continue;

      const current = players.get(playerKey) || {
        playerId: entry.playerId,
        userId: entry.userId,
        displayName: entry.displayName || 'Người chơi',
        avatarUrl: entry.avatarUrl,
        teamId: entry.teamId,
        points: 0,
        rounds: 0,
      };
      current.points += Number(entry.placement) || 0;
      current.rounds += 1;
      current.teamId = current.teamId || entry.teamId;
      current.userId = current.userId || entry.userId;
      current.avatarUrl = current.avatarUrl || entry.avatarUrl;
      players.set(playerKey, current);
    }
  }

  return players;
};

const sumTeamPoints = (lockedMatches: RankedMatch[]): Map<string, number> => {
  const teamPoints = new Map<string, number>();
  for (const match of lockedMatches) {
    for (const entry of match.entries) {
      if (!entry.teamId) continue;
      teamPoints.set(
        entry.teamId,
        (teamPoints.get(entry.teamId) || 0) + (Number(entry.placement) || 0)
      );
    }
  }
  return teamPoints;
};

/** Đội có tổng điểm thấp nhất duy nhất thắng; bằng điểm nhau là hòa. */
const inferWinningTeamId = (teamPoints: Map<string, number>): string | null | undefined => {
  if (teamPoints.size === 0) return undefined;
  const minPoints = Math.min(...teamPoints.values());
  const winners = [...teamPoints.entries()].filter(([, points]) => points === minPoints);
  return winners.length === 1 ? winners[0][0] : null;
};

interface PlayerRole {
  isCaptain: boolean;
  isHost: boolean;
}

type SeriesBase = Omit<
  SeriesRecord,
  'playerId' | 'userId' | 'displayName' | 'avatarUrl' | 'points' | 'result' | 'rounds' | 'isCaptain' | 'isHost'
>;

const recordsFromPlayerResults = (
  ranking: SeriesRanking,
  base: SeriesBase,
  lockedRoundCount: number,
  roleOf: (playerId?: string) => PlayerRole
): SeriesRecord[] =>
  (ranking.playerResults || [])
    .filter((player) => !!player?.displayName)
    .map((player) => ({
      ...base,
      ...roleOf(player.playerId),
      playerId: player.playerId,
      userId: player.userId,
      displayName: player.displayName,
      avatarUrl: player.avatarUrl,
      points: Number(player.totalPoints) || 0,
      result: resolveSeriesResult(player.teamId, ranking.winningTeamId, ranking.teamResults),
      rounds: Number(player.matchesPlayed) || lockedRoundCount,
    }));

const recordsFromRounds = (
  lockedMatches: RankedMatch[],
  base: SeriesBase,
  roleOf: (playerId?: string) => PlayerRole
): SeriesRecord[] => {
  const winningTeamId = inferWinningTeamId(sumTeamPoints(lockedMatches));

  return [...aggregateLockedRounds(lockedMatches).values()].map((player) => ({
    ...base,
    ...roleOf(player.playerId),
    playerId: player.playerId,
    userId: player.userId,
    displayName: player.displayName,
    avatarUrl: player.avatarUrl,
    points: player.points,
    result: resolveSeriesResult(player.teamId, winningTeamId),
    rounds: player.rounds,
  }));
};

/**
 * Mỗi phòng hoàn tất 3 đợt là một trận. Chỉ lấy phòng đã chốt đủ 3 đợt;
 * phòng đang xếp dở không được tính để tránh làm sai điểm trung bình.
 */
export const collectSeriesRecords = (rooms: any[]): SeriesRecord[] => {
  const records: SeriesRecord[] = [];

  for (const room of rooms) {
    const ranking = room?.matchSummary?.ranking as SeriesRanking | undefined;
    if (!ranking || !Array.isArray(ranking.matches)) continue;

    const lockedMatches = (ranking.matches as RankedMatch[]).filter(
      (match) => match?.status === 'LOCKED' && Array.isArray(match.entries)
    );
    if (lockedMatches.length === 0) continue;

    const finalizedAt = Number(ranking.finalizedAt) || 0;
    const captainPlayerIds = new Set(
      (room?.captains || []).map((captain: any) => String(captain?.playerId || ''))
    );
    const hostPlayerId = String(room?.hostId || '');
    const teamCount = Array.isArray(room?.teams) && room.teams.length > 0
      ? room.teams.length
      : undefined;
    const roleOf = (playerId?: string): PlayerRole => {
      const key = String(playerId || '');
      return {
        isCaptain: !!key && captainPlayerIds.has(key),
        isHost: !!key && hostPlayerId === key,
      };
    };
    const base = {
      roomId: String(room?._id || room?.code || 'room'),
      roomCode: room?.code,
      teamCount,
      lockedAt:
        finalizedAt ||
        lockedMatches.reduce((max, match) => Math.max(max, Number(match.lockedAt) || 0), 0) ||
        Number(room?.matchSummary?.finishedAt) ||
        0,
    };

    if (finalizedAt && Array.isArray(ranking.playerResults) && ranking.playerResults.length > 0) {
      records.push(...recordsFromPlayerResults(ranking, base, lockedMatches.length, roleOf));
      continue;
    }

    // Dữ liệu cũ có thể thiếu playerResults dù đã khóa đủ 3 đợt: tự cộng điểm các đợt.
    if (lockedMatches.length < 3) continue;
    records.push(...recordsFromRounds(lockedMatches, base, roleOf));
  }

  return records;
};

/**
 * Mẫu số cho Skip: số series đã chốt mà hệ thống ghi nhận được, đếm theo phòng.
 * Đếm từ cùng nguồn với số trận đã chơi để W + L + S không lệch giữa hai cột.
 */
export const countFinalizedSeries = (rooms: any[]): number =>
  new Set(collectSeriesRecords(rooms).map((record) => record.roomId)).size;
