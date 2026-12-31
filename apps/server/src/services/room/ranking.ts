import {
  Player,
  RankedMatch,
  RankedTeamResult,
  RoomState,
  SeriesPlayerResult,
  SeriesRanking,
  SeriesTeamResult,
} from '@banpick/shared';
import { roomBetRules } from './betRules';
import { roomPaymentRules } from './paymentRules';

/** Xếp hạng chỉ áp dụng cho đội hình đã chốt ở matchSummary, không dùng lobby. */
const getRankingPlayers = (room: RoomState): Player[] => {
  const players = new Map<string, Player>();
  (room.matchSummary?.teams || []).forEach((team) => {
    team.players.forEach((player) => players.set(player.id, player));
  });
  return Array.from(players.values());
};

const getSeriesRanking = (room: RoomState): SeriesRanking => {
  if (!room.matchSummary) {
    throw new Error('Chưa có thông tin kết thúc trận đấu');
  }
  if (!room.matchSummary.ranking) {
    room.matchSummary.ranking = { matches: [] };
  }
  return room.matchSummary.ranking;
};

/** Điểm thấp hơn là tốt hơn; bằng điểm nhau thì cùng hạng và không có đội thắng. */
const rankTeams = <T extends { totalPoints: number; rank: number }>(teams: T[]): void => {
  const sorted = [...teams].sort((a, b) => a.totalPoints - b.totalPoints);
  let previousPoints: number | null = null;
  let currentRank = 0;
  sorted.forEach((team, index) => {
    if (previousPoints === null || team.totalPoints !== previousPoints) {
      currentRank = index + 1;
      previousPoints = team.totalPoints;
    }
    team.rank = currentRank;
  });
};

interface RankingOptions {
  /** Trận nhập offline có thể bỏ qua bước quay Tộc/Hệ. */
  requireClanReveal?: boolean;
  /** Trận nhập tay ghi mốc kết thúc thật; trận live để trống để dùng now. */
  timestamp?: number;
  /** pvpId ván game thật của đợt này (từ đồng bộ rank); thiếu thì giữ giá trị cũ của đợt. */
  pvpId?: string;
}

const PVP_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** Chuẩn hoá pvpId tuỳ chọn: rỗng/thiếu = không có; sai định dạng thì chặn. */
export const normalizeRankingPvpId = (raw: unknown): string | undefined => {
  if (raw === undefined || raw === null) return undefined;
  const value = String(raw).trim();
  if (!value) return undefined;
  if (!PVP_ID_RE.test(value)) throw new Error('pvpId không hợp lệ (8–64 ký tự chữ, số, _ hoặc -)');
  return value;
};

const rankingTimestampOrNow = (value?: number): number =>
  Number.isFinite(value) && Number(value) > 0 ? Number(value) : Date.now();

const buildRankedMatch = (
  room: RoomState,
  roundNumber: number,
  playerIds: string[],
  actor: string,
  status: 'DRAFT' | 'LOCKED',
  options: RankingOptions = {}
): RankedMatch => {
  if (!room.matchSummary) throw new Error('Chưa có thông tin kết thúc trận đấu');
  if (room.status !== 'FINISHED') throw new Error('Chỉ có thể xếp hạng sau khi trận đấu kết thúc');
  if (!Number.isInteger(roundNumber) || roundNumber < 1 || roundNumber > 3) {
    throw new Error('Đợt xếp hạng không hợp lệ');
  }

  const revealed = (room.matchSummary.clanResults || []).some(
    (result) => result.rollNumber === roundNumber
  );
  if (options.requireClanReveal !== false && !revealed) {
    throw new Error(`Đợt ${roundNumber} chưa được công bố Tộc/Hệ`);
  }

  if (!Array.isArray(playerIds)) {
    throw new Error('Danh sách xếp hạng không hợp lệ');
  }

  const pool = getRankingPlayers(room);
  if (pool.length === 0) throw new Error('Chưa có đội hình để xếp hạng');
  if (playerIds.length !== pool.length) {
    throw new Error(`Cần xếp hạng đủ ${pool.length} người chơi`);
  }

  const poolById = new Map(pool.map((player) => [player.id, player]));
  const seen = new Set<string>();
  const entries = playerIds.map((playerId, index) => {
    if (typeof playerId !== 'string') throw new Error('Danh sách xếp hạng không hợp lệ');
    const player = poolById.get(playerId);
    if (!player) throw new Error('Có người chơi không thuộc đội hình');
    if (seen.has(playerId)) throw new Error('Danh sách xếp hạng bị trùng người chơi');
    seen.add(playerId);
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

  const teamResults: RankedTeamResult[] = room.matchSummary.teams.map((team) => ({
    teamId: team.id,
    teamName: team.name,
    totalPoints: teamPointMap.get(team.id) || 0,
    rank: 0,
    result: 'DRAW' as RankedTeamResult['result'],
  }));

  if (teamResults.length > 0) {
    const totals = teamResults.map((team) => team.totalPoints);
    const minPoints = Math.min(...totals);
    const maxPoints = Math.max(...totals);
    const allEqual = totals.every((total) => total === totals[0]);

    rankTeams(teamResults);

    teamResults.forEach((team) => {
      if (allEqual) team.result = 'DRAW';
      else if (team.totalPoints === minPoints) team.result = 'WIN';
      else if (team.totalPoints === maxPoints) team.result = 'LOSS';
      else team.result = 'DRAW';
    });
  }

  const winners = teamResults.filter((team) => team.result === 'WIN');
  const timestamp = rankingTimestampOrNow(options.timestamp);
  const pvpId = normalizeRankingPvpId(options.pvpId);
  return {
    roundNumber,
    status,
    entries,
    teamResults,
    winningTeamId: winners.length === 1 ? winners[0].teamId : null,
    ...(pvpId ? { pvpId } : {}),
    enteredBy: actor,
    updatedAt: timestamp,
    ...(status === 'LOCKED' ? { lockedAt: timestamp } : {}),
  };
};

/** Đủ 3 đợt LOCKED thì chốt toàn series: tổng điểm, W/L/D và thứ hạng cho từng người/đội. */
const finalizeRankingIfComplete = (room: RoomState, options: RankingOptions = {}): void => {
  if (!room.matchSummary?.ranking) return;
  const ranking = room.matchSummary.ranking;
  const matches = [...ranking.matches].sort((a, b) => a.roundNumber - b.roundNumber);

  const allRoundsLocked =
    matches.length === 3 &&
    [1, 2, 3].every((round) =>
      matches.some((match) => match.roundNumber === round && match.status === 'LOCKED')
    );
  if (!allRoundsLocked) return;

  const playerResults: SeriesPlayerResult[] = getRankingPlayers(room).map((player) => ({
    playerId: player.id,
    userId: player.userId,
    displayName: player.displayName,
    avatarUrl: player.avatarUrl,
    cosmetics: player.cosmetics,
    teamId: player.teamId,
    totalPoints: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    matchesPlayed: 0,
  }));
  const playerById = new Map(playerResults.map((player) => [player.playerId, player]));

  const teamResults: SeriesTeamResult[] = room.matchSummary.teams.map((team) => ({
    teamId: team.id,
    teamName: team.name,
    totalPoints: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    rank: 0,
  }));
  const teamById = new Map(teamResults.map((team) => [team.teamId, team]));

  matches.forEach((match) => {
    const resultByTeam = new Map(match.teamResults.map((team) => [team.teamId, team.result]));

    match.entries.forEach((entry) => {
      const player = playerById.get(entry.playerId);
      if (!player) return;
      player.totalPoints += entry.placement;
      player.matchesPlayed += 1;
      const result = entry.teamId ? resultByTeam.get(entry.teamId) : undefined;
      if (result === 'WIN') player.wins += 1;
      else if (result === 'LOSS') player.losses += 1;
      else if (result === 'DRAW') player.draws += 1;
    });

    match.teamResults.forEach((teamResult) => {
      const team = teamById.get(teamResult.teamId);
      if (!team) return;
      team.totalPoints += teamResult.totalPoints;
      if (teamResult.result === 'WIN') team.wins += 1;
      else if (teamResult.result === 'LOSS') team.losses += 1;
      else team.draws += 1;
    });
  });

  rankTeams(teamResults);

  playerResults.sort(
    (a, b) => a.totalPoints - b.totalPoints || b.wins - a.wins || a.displayName.localeCompare(b.displayName)
  );

  const minPoints = Math.min(...teamResults.map((team) => team.totalPoints));
  const winners = teamResults.filter((team) => team.totalPoints === minPoints);

  ranking.finalizedAt = rankingTimestampOrNow(options.timestamp);
  ranking.playerResults = playerResults;
  ranking.teamResults = teamResults;
  ranking.winningTeamId = winners.length === 1 ? winners[0].teamId : null;
  // Luật kèo đóng băng lúc chốt: lịch sử và thưởng không đổi khi admin sửa cấu hình về sau.
  ranking.betRules = roomBetRules(room);
  ranking.paymentRules = roomPaymentRules(room);
};

const upsertRound = (room: RoomState, match: RankedMatch): void => {
  const ranking = getSeriesRanking(room);
  ranking.matches = [...ranking.matches.filter((item) => item.roundNumber !== match.roundNumber), match].sort(
    (a, b) => a.roundNumber - b.roundNumber
  );
};

const findRound = (room: RoomState, roundNumber: number): RankedMatch | undefined =>
  getSeriesRanking(room).matches.find((match) => match.roundNumber === roundNumber);

/** Nháp thứ tự xếp hạng của một đợt; đợt đã khóa phải mở khóa trước khi sửa. */
export const saveRankingDraft = (
  room: RoomState,
  roundNumber: number,
  playerIds: string[],
  actor: string,
  options: RankingOptions = {}
): void => {
  const existing = findRound(room, roundNumber);
  if (existing?.status === 'LOCKED') {
    throw new Error('Trận này đã khóa. Hãy mở khóa trước khi chỉnh sửa');
  }
  // Không gửi pvpId (vd sau khi reload chưa sync lại) thì giữ pvpId đã lưu của đợt đó.
  const pvpId = normalizeRankingPvpId(options.pvpId) ?? existing?.pvpId;
  upsertRound(room, buildRankedMatch(room, roundNumber, playerIds, actor, 'DRAFT', { ...options, pvpId }));
};

/** Khóa đợt: hết 3 đợt LOCKED thì toàn bộ series tự chốt kết quả. */
export const lockRankingRound = (
  room: RoomState,
  roundNumber: number,
  playerIds: string[],
  actor: string,
  options: RankingOptions = {}
): void => {
  const existing = findRound(room, roundNumber);
  if (existing?.status === 'LOCKED') {
    throw new Error('Trận này đã được khóa trước đó');
  }
  const pvpId = normalizeRankingPvpId(options.pvpId) ?? existing?.pvpId;
  upsertRound(room, buildRankedMatch(room, roundNumber, playerIds, actor, 'LOCKED', { ...options, pvpId }));
  finalizeRankingIfComplete(room, options);
};

export const unlockRankingRound = (room: RoomState, roundNumber: number, actor: string): void => {
  const match = findRound(room, roundNumber);
  if (!match || match.status !== 'LOCKED') {
    throw new Error('Trận này chưa được khóa');
  }

  match.status = 'DRAFT';
  match.updatedAt = Date.now();
  match.enteredBy = actor;
  delete match.lockedAt;

  // Mở khóa một đợt thì kết quả series đã chốt không còn giá trị.
  const ranking = getSeriesRanking(room);
  ranking.finalizedAt = undefined;
  ranking.playerResults = undefined;
  ranking.teamResults = undefined;
  ranking.winningTeamId = undefined;
  delete ranking.betRules;
  delete ranking.paymentRules;
};
