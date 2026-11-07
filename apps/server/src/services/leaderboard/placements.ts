import type { RankedMatch, SeriesRanking } from '@banpick/shared';

export interface RoomStanding {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  teamId?: string;
  totalPoints: number;
  placement: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
}

export interface PlayerSeriesPlacement {
  userId: string;
  matchKey: string;
  roomCode?: string;
  placement: number;
  totalPoints: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
  teamId?: string;
}

export interface PlacementSummary {
  matches: PlayerSeriesPlacement[];
  total: number;
  counts: Record<string, number>;
  top3Count: number;
  avgPlacement: number;
  bestPlacement: number;
  worstPlacement: number;
  currentWinStreak: number;
  longestWinStreak: number;
}

const lockedMatches = (ranking: SeriesRanking): RankedMatch[] =>
  (Array.isArray(ranking.matches) ? ranking.matches : []).filter(
    (match) => match?.status === 'LOCKED' && Array.isArray(match.entries)
  );

const resolveWinningTeamId = (ranking: SeriesRanking): string | null | undefined => {
  if (typeof ranking.winningTeamId === 'string') return ranking.winningTeamId;
  if (ranking.winningTeamId === null) return null;

  const teamResults = Array.isArray(ranking.teamResults) ? ranking.teamResults : [];
  if (teamResults.length > 0) {
    const min = Math.min(...teamResults.map((team) => Number(team.totalPoints) || 0));
    const winners = teamResults.filter((team) => (Number(team.totalPoints) || 0) === min);
    return winners.length === 1 ? winners[0].teamId : null;
  }

  const playerResults = Array.isArray(ranking.playerResults) ? ranking.playerResults : [];
  if (playerResults.length > 0) {
    const teamPoints = new Map<string, number>();
    for (const player of playerResults) {
      if (!player.teamId) continue;
      teamPoints.set(
        player.teamId,
        (teamPoints.get(player.teamId) || 0) + (Number(player.totalPoints) || 0)
      );
    }
    if (teamPoints.size > 0) {
      const min = Math.min(...teamPoints.values());
      const winners = [...teamPoints.entries()].filter(([, points]) => points === min);
      return winners.length === 1 ? winners[0][0] : null;
    }
  }

  const teamPoints = new Map<string, number>();
  for (const match of lockedMatches(ranking)) {
    for (const entry of match.entries) {
      if (!entry.teamId) continue;
      teamPoints.set(
        entry.teamId,
        (teamPoints.get(entry.teamId) || 0) + (Number(entry.placement) || 0)
      );
    }
  }
  if (teamPoints.size === 0) return undefined;
  const min = Math.min(...teamPoints.values());
  const winners = [...teamPoints.entries()].filter(([, points]) => points === min);
  return winners.length === 1 ? winners[0][0] : null;
};

const resolveResult = (
  teamId: string | undefined,
  winningTeamId: string | null | undefined
): 'WIN' | 'LOSS' | 'DRAW' | null => {
  if (!teamId || winningTeamId === undefined) return null;
  if (winningTeamId === null) return 'DRAW';
  return teamId === winningTeamId ? 'WIN' : 'LOSS';
};

const applyCompetitionRank = <T extends { totalPoints: number }>(rows: T[]): Array<T & { placement: number }> =>
  [...rows]
    .sort((a, b) => a.totalPoints - b.totalPoints)
    .map((row, _index, sorted) => ({
      ...row,
      placement: 1 + sorted.filter((other) => other.totalPoints < row.totalPoints).length,
    }));

/** Trả về bảng xếp hạng từng người trong một trận (series), ưu tiên playerResults đã chốt. */
export const collectRoomStandings = (room: any): RoomStanding[] => {
  const ranking = room?.matchSummary?.ranking as SeriesRanking | undefined;
  if (!ranking) return [];
  const matches = lockedMatches(ranking);
  const finalized = !!ranking.finalizedAt || matches.length >= 3;
  if (!finalized) return [];

  const winningTeamId = resolveWinningTeamId(ranking);
  const playerResults = Array.isArray(ranking.playerResults) ? ranking.playerResults : [];

  if (playerResults.length > 0) {
    const rows = playerResults
      .filter((player) => !!player.userId)
      .map((player) => ({
        userId: String(player.userId),
        displayName: player.displayName || 'Người chơi',
        avatarUrl: player.avatarUrl,
        teamId: player.teamId,
        totalPoints: Number(player.totalPoints) || 0,
      }));
    return applyCompetitionRank(rows).map((row) => ({
      ...row,
      result: resolveResult(row.teamId, winningTeamId),
    }));
  }

  if (matches.length < 3) return [];
  const players = new Map<
    string,
    {
      userId: string;
      displayName: string;
      avatarUrl?: string;
      teamId?: string;
      totalPoints: number;
    }
  >();
  for (const match of matches) {
    for (const entry of match.entries) {
      if (!entry.userId) continue;
      const current = players.get(entry.userId) || {
        userId: String(entry.userId),
        displayName: entry.displayName || 'Người chơi',
        avatarUrl: entry.avatarUrl,
        teamId: entry.teamId,
        totalPoints: 0,
      };
      current.totalPoints += Number(entry.placement) || 0;
      current.teamId = current.teamId || entry.teamId;
      current.displayName = current.displayName || entry.displayName || 'Người chơi';
      current.avatarUrl = current.avatarUrl || entry.avatarUrl;
      players.set(entry.userId, current);
    }
  }

  return applyCompetitionRank([...players.values()]).map((row) => ({
    ...row,
    result: resolveResult(row.teamId, winningTeamId),
  }));
};

export const roomLockedAt = (room: any): number => {
  const ranking = room?.matchSummary?.ranking as SeriesRanking | undefined;
  const matches = ranking ? lockedMatches(ranking) : [];
  const maxLockedAt = matches.reduce(
    (max, match) => Math.max(max, Number(match.lockedAt) || 0),
    0
  );
  return (
    Number(ranking?.finalizedAt) ||
    maxLockedAt ||
    Number(room?.matchSummary?.finishedAt) ||
    0
  );
};

export const buildPlacementMap = (rooms: any[]): Map<string, PlacementSummary> => {
  const byUser = new Map<string, PlayerSeriesPlacement[]>();

  for (const room of rooms) {
    const standings = collectRoomStandings(room);
    if (standings.length === 0) continue;
    const matchKey = String(room?._id || room?.code || '');
    const roomCode = room?.code;
    const lockedAt = roomLockedAt(room);
    for (const standing of standings) {
      const list = byUser.get(standing.userId) || [];
      list.push({
        userId: standing.userId,
        matchKey,
        roomCode,
        placement: standing.placement,
        totalPoints: standing.totalPoints,
        result: standing.result,
        lockedAt,
        teamId: standing.teamId,
      });
      byUser.set(standing.userId, list);
    }
  }

  const result = new Map<string, PlacementSummary>();
  for (const [userId, rows] of byUser) {
    const matches = [...rows].sort(
      (a, b) => b.lockedAt - a.lockedAt || a.matchKey.localeCompare(b.matchKey)
    );
    const total = matches.length;
    const counts: Record<string, number> = {};
    for (const match of matches) {
      counts[String(match.placement)] = (counts[String(match.placement)] || 0) + 1;
    }
    const placements = matches.map((match) => match.placement);
    const top3Count = placements.filter((placement) => placement <= 3).length;
    const asc = [...matches].sort(
      (a, b) => a.lockedAt - b.lockedAt || a.matchKey.localeCompare(b.matchKey)
    );
    let longestWinStreak = 0;
    let run = 0;
    for (const match of asc) {
      if (match.result === 'WIN') {
        run += 1;
        longestWinStreak = Math.max(longestWinStreak, run);
      } else {
        run = 0;
      }
    }
    let currentWinStreak = 0;
    for (const match of matches) {
      if (match.result !== 'WIN') break;
      currentWinStreak += 1;
    }

    result.set(userId, {
      matches,
      total,
      counts,
      top3Count,
      avgPlacement:
        total > 0
          ? Math.round((placements.reduce((sum, value) => sum + value, 0) / total) * 100) / 100
          : 0,
      bestPlacement: total > 0 ? Math.min(...placements) : 0,
      worstPlacement: total > 0 ? Math.max(...placements) : 0,
      currentWinStreak,
      longestWinStreak,
    });
  }

  return result;
};

export interface ProfileFormEntry {
  matchKey: string;
  roomCode?: string;
  placement: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
}

export interface AccountProfileStats {
  totalMatches: number;
  winRate: number;
  podiumRate: number;
  top3Count: number;
  avgPlacement: number;
  bestPlacement: number;
  worstPlacement: number;
  placementCounts: Record<string, number>;
  currentWinStreak: number;
  longestWinStreak: number;
  form: ProfileFormEntry[];
}

export const buildAccountProfileStats = (
  placements: Map<string, PlacementSummary>,
  userId: string
): AccountProfileStats => {
  const summary = placements.get(userId);
  if (!summary) {
    return {
      totalMatches: 0,
      winRate: 0,
      podiumRate: 0,
      top3Count: 0,
      avgPlacement: 0,
      bestPlacement: 0,
      worstPlacement: 0,
      placementCounts: {},
      currentWinStreak: 0,
      longestWinStreak: 0,
      form: [],
    };
  }
  const wins = summary.matches.filter((match) => match.result === 'WIN').length;
  const losses = summary.matches.filter((match) => match.result === 'LOSS').length;
  const draws = summary.matches.filter((match) => match.result === 'DRAW').length;
  const decided = wins + losses + draws;

  return {
    totalMatches: summary.total,
    winRate: decided > 0 ? Math.round((wins / decided) * 100) / 100 : 0,
    podiumRate: summary.total > 0 ? Math.round((summary.top3Count / summary.total) * 100) / 100 : 0,
    top3Count: summary.top3Count,
    avgPlacement: summary.avgPlacement,
    bestPlacement: summary.bestPlacement,
    worstPlacement: summary.worstPlacement,
    placementCounts: summary.counts,
    currentWinStreak: summary.currentWinStreak,
    longestWinStreak: summary.longestWinStreak,
    form: summary.matches.slice(0, 10).map((match) => ({
      matchKey: match.matchKey,
      roomCode: match.roomCode,
      placement: match.placement,
      result: match.result,
      lockedAt: match.lockedAt,
    })),
  };
};

export interface RivalSummary {
  opponentId: string;
  displayName: string;
  avatarUrl?: string;
  matches: number;
  together: number;
  against: number;
  wins: number;
  losses: number;
  draws: number;
  avgPlacement: number;
  lastMetAt: number;
}

export const buildRivals = (
  rooms: any[],
  accounts: Map<string, { displayName: string; avatarUrl?: string }>,
  userId: string,
  limit = 6
): RivalSummary[] => {
  const rivals = new Map<
    string,
    {
      opponentId: string;
      displayName: string;
      avatarUrl?: string;
      matches: number;
      together: number;
      against: number;
      wins: number;
      losses: number;
      draws: number;
      placementTotal: number;
      lastMetAt: number;
    }
  >();

  for (const room of rooms) {
    const standings = collectRoomStandings(room);
    const me = standings.find((standing) => standing.userId === userId);
    if (!me) continue;
    const lockedAt = roomLockedAt(room);

    for (const opponent of standings) {
      if (opponent.userId === userId) continue;
      const profile = accounts.get(opponent.userId);
      const current = rivals.get(opponent.userId) || {
        opponentId: opponent.userId,
        displayName: profile?.displayName || opponent.displayName,
        avatarUrl: profile?.avatarUrl || opponent.avatarUrl,
        matches: 0,
        together: 0,
        against: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        placementTotal: 0,
        lastMetAt: 0,
      };
      current.matches += 1;
      current.placementTotal += me.placement;
      current.lastMetAt = Math.max(current.lastMetAt, lockedAt);
      if (me.teamId && opponent.teamId && me.teamId === opponent.teamId) {
        current.together += 1;
      } else {
        current.against += 1;
        if (me.result === 'WIN') current.wins += 1;
        else if (me.result === 'LOSS') current.losses += 1;
        else if (me.result === 'DRAW') current.draws += 1;
      }
      rivals.set(opponent.userId, current);
    }
  }

  return [...rivals.values()]
    .sort(
      (a, b) =>
        b.matches - a.matches ||
        a.displayName.localeCompare(b.displayName, 'vi') ||
        a.opponentId.localeCompare(b.opponentId)
    )
    .slice(0, Math.max(1, Math.min(20, limit)))
    .map(({ placementTotal, ...rival }) => ({
      ...rival,
      avgPlacement:
        rival.matches > 0
          ? Math.round((placementTotal / rival.matches) * 100) / 100
          : 0,
    }));
};
