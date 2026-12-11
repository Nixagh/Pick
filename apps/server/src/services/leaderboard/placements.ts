import { TEAM_FORMAT_SPECS } from '@banpick/shared';
import type { RankedMatch, ResolvedTeamFormat, SeriesRanking } from '@banpick/shared';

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
  /** Cách chia thực tế của series; phòng cũ không có thể thức thì để trống. */
  format?: ResolvedTeamFormat;
  /** Số đội của series, suy từ thể thức hoặc số captain đã chốt. */
  teamCount?: number;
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

/** Cách chia thực tế của một series: thể thức đã chốt, phòng RANDOM dùng resolvedTeamFormat. */
export const resolveRoomFormat = (room: any): ResolvedTeamFormat | undefined => {
  const config = room?.config;
  const format = config?.resolvedTeamFormat ?? config?.teamFormat;
  return format === 'SOLO' || format === 'DUO' || format === 'SQUAD' ? format : undefined;
};

/** Số đội của series: ưu tiên dữ liệu phòng, chốt bằng ràng buộc cứng của thể thức. */
const resolveRoomTeamCount = (room: any, format?: ResolvedTeamFormat): number | undefined => {
  const teams = Array.isArray(room?.teams) ? room.teams.length : 0;
  if (teams > 0) return teams;
  const teamResults = Array.isArray(room?.matchSummary?.ranking?.teamResults)
    ? room.matchSummary.ranking.teamResults.length
    : 0;
  if (teamResults > 0) return teamResults;
  const captains = Array.isArray(room?.captains) ? room.captains.length : 0;
  if (captains > 0) return captains;
  const configured = Number(room?.config?.numCaptains) || 0;
  if (configured > 0) return configured;
  return format ? TEAM_FORMAT_SPECS[format].numCaptains : undefined;
};

export const buildPlacementMap = (rooms: any[]): Map<string, PlacementSummary> => {
  const byUser = new Map<string, PlayerSeriesPlacement[]>();

  for (const room of rooms) {
    const standings = collectRoomStandings(room);
    if (standings.length === 0) continue;
    const matchKey = String(room?._id || room?.code || '');
    const roomCode = room?.code;
    const lockedAt = roomLockedAt(room);
    const format = resolveRoomFormat(room);
    const teamCount = resolveRoomTeamCount(room, format);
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
        format,
        teamCount,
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

/**
 * Mẫu số Skip cho khối hồ sơ: đếm thẳng từ bảng xếp hạng đã dựng,
 * để "số series tham gia" và "tổng series" không lệch nhau khi phòng thiếu dữ liệu đợt.
 */
export const countPlacementSeries = (placements: Map<string, PlacementSummary>): number => {
  const keys = new Set<string>();
  for (const summary of placements.values()) {
    for (const match of summary.matches) keys.add(match.matchKey);
  }
  return keys.size;
};

export interface ProfileFormEntry {
  matchKey: string;
  roomCode?: string;
  placement: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
}

export interface AccountProfileStats {
  /** Số series đã chốt người này thực sự tham gia. */
  totalMatches: number;
  /** Số series đã chốt toàn hệ thống — mẫu số của Skip. */
  totalSeries: number;
  played: number;
  /** Series hệ thống đã chốt mà người này không góp mặt: totalSeries − played. */
  skipped: number;
  /** Vẫn giữ trong dữ liệu dù bảng chính ẩn ô Hòa; W + L + S < totalSeries khi có trận hòa. */
  draws: number;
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

const emptyProfileStats = (totalSeries: number): AccountProfileStats => ({
  totalMatches: 0,
  totalSeries,
  played: 0,
  skipped: totalSeries,
  draws: 0,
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
});

export const buildAccountProfileStats = (
  placements: Map<string, PlacementSummary>,
  userId: string,
  options: { totalSeries?: number; formSize?: number } = {}
): AccountProfileStats => {
  const totalSeries = Math.max(0, Math.trunc(options.totalSeries ?? 0));
  const formSize = Math.max(1, Math.trunc(options.formSize ?? 10));
  const summary = placements.get(userId);
  if (!summary) return emptyProfileStats(totalSeries);
  const wins = summary.matches.filter((match) => match.result === 'WIN').length;
  const losses = summary.matches.filter((match) => match.result === 'LOSS').length;
  const draws = summary.matches.filter((match) => match.result === 'DRAW').length;
  const decided = wins + losses + draws;
  const played = summary.total;

  return {
    totalMatches: played,
    totalSeries: Math.max(totalSeries, played),
    played,
    skipped: Math.max(0, Math.max(totalSeries, played) - played),
    draws,
    winRate: decided > 0 ? Math.round((wins / decided) * 100) / 100 : 0,
    podiumRate: summary.total > 0 ? Math.round((summary.top3Count / summary.total) * 100) / 100 : 0,
    top3Count: summary.top3Count,
    avgPlacement: summary.avgPlacement,
    bestPlacement: summary.bestPlacement,
    worstPlacement: summary.worstPlacement,
    placementCounts: summary.counts,
    currentWinStreak: summary.currentWinStreak,
    longestWinStreak: summary.longestWinStreak,
    form: summary.matches.slice(0, formSize).map((match) => ({
      matchKey: match.matchKey,
      roomCode: match.roomCode,
      placement: match.placement,
      result: match.result,
      lockedAt: match.lockedAt,
    })),
  };
};

export interface ProfileFormRow extends ProfileFormEntry {
  totalPoints: number;
  format?: ResolvedTeamFormat;
  teamCount?: number;
}

export interface ProfileFormPage {
  items: ProfileFormRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProfileFormQuery {
  page?: number;
  pageSize?: number;
  result?: 'WIN' | 'LOSS' | 'DRAW' | 'NONE';
  format?: ResolvedTeamFormat;
  from?: number;
  to?: number;
  room?: string;
}

const matchFormFilter = (match: PlayerSeriesPlacement, query: ProfileFormQuery): boolean => {
  if (query.result && (match.result ?? 'NONE') !== query.result) return false;
  if (query.format && match.format !== query.format) return false;
  if (query.from && match.lockedAt < query.from) return false;
  if (query.to && match.lockedAt > query.to) return false;
  if (query.room && String(match.roomCode || '').toUpperCase() !== query.room) return false;
  return true;
};

/** Lịch sử phong độ đầy đủ cho modal; khối xem nhanh vẫn dùng `form` 10 trận. */
export const buildProfileFormPage = (
  placements: Map<string, PlacementSummary>,
  userId: string,
  query: ProfileFormQuery = {}
): ProfileFormPage => {
  const summary = placements.get(userId);
  const pageSize = Math.min(100, Math.max(1, Math.trunc(query.pageSize ?? 20)));
  const page = Math.max(0, Math.trunc(query.page ?? 0));
  if (!summary) return { items: [], total: 0, page, pageSize };

  const rows = summary.matches.filter((match) => matchFormFilter(match, query));
  return {
    items: rows.slice(page * pageSize, page * pageSize + pageSize).map((match) => ({
      matchKey: match.matchKey,
      roomCode: match.roomCode,
      placement: match.placement,
      result: match.result,
      lockedAt: match.lockedAt,
      totalPoints: match.totalPoints,
      format: match.format,
      teamCount: match.teamCount,
    })),
    total: rows.length,
    page,
    pageSize,
  };
};

interface RivalAccumulation {
  opponentId: string;
  displayName: string;
  avatarUrl?: string;
  matches: number;
  together: number;
  against: number;
  wins: number;
  losses: number;
  draws: number;
  bothLost: number;
  placementTotal: number;
  lastMetAt: number;
}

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
  /** Số trận đối đầu mà cả hai đội đều không về nhất, nên cả hai bên cùng bị tính thua. */
  bothLost: number;
  avgPlacement: number;
  lastMetAt: number;
}

const emptyRival = (
  opponentId: string,
  displayName: string,
  avatarUrl?: string
): RivalAccumulation => ({
  opponentId,
  displayName,
  avatarUrl,
  matches: 0,
  together: 0,
  against: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  bothLost: 0,
  placementTotal: 0,
  lastMetAt: 0,
});

const withAvgPlacement = <T extends Omit<RivalAccumulation, 'placementTotal'>>(
  rival: T,
  placementTotal: number
) => ({
  ...rival,
  avgPlacement:
    rival.matches > 0 ? Math.round((placementTotal / rival.matches) * 100) / 100 : 0,
});

const accumulateRivals = (
  rooms: any[],
  accounts: Map<string, { displayName: string; avatarUrl?: string }>,
  userId: string
): RivalAccumulation[] => {
  const rivals = new Map<string, RivalAccumulation>();

  for (const room of rooms) {
    const standings = collectRoomStandings(room);
    const me = standings.find((standing) => standing.userId === userId);
    if (!me) continue;
    const lockedAt = roomLockedAt(room);

    for (const opponent of standings) {
      if (opponent.userId === userId) continue;
      const profile = accounts.get(opponent.userId);
      const current =
        rivals.get(opponent.userId) ||
        emptyRival(
          opponent.userId,
          profile?.displayName || opponent.displayName,
          profile?.avatarUrl || opponent.avatarUrl
        );
      current.matches += 1;
      // Hạng TB là hạng của chính người xem trong các trận gặp người này, không phải hạng của đối thủ.
      current.placementTotal += me.placement;
      current.lastMetAt = Math.max(current.lastMetAt, lockedAt);
      if (me.teamId && opponent.teamId && me.teamId === opponent.teamId) {
        current.together += 1;
      } else {
        current.against += 1;
        if (me.result === 'WIN') current.wins += 1;
        else if (me.result === 'LOSS') {
          current.losses += 1;
          // Chỉ đội về nhất mới "thắng", mọi đội còn lại đều "thua", nên hai đội khác nhau
          // có thể cùng thua một trận. Số này cộng dồn như nhau ở cả hai phía.
          if (opponent.result === 'LOSS') current.bothLost += 1;
        } else if (me.result === 'DRAW') current.draws += 1;
      }
      rivals.set(opponent.userId, current);
    }
  }

  return [...rivals.values()];
};

export const buildRivals = (
  rooms: any[],
  accounts: Map<string, { displayName: string; avatarUrl?: string }>,
  userId: string,
  limit = 6
): RivalSummary[] =>
  accumulateRivals(rooms, accounts, userId)
    .sort(
      (a, b) =>
        b.matches - a.matches ||
        a.displayName.localeCompare(b.displayName, 'vi') ||
        a.opponentId.localeCompare(b.opponentId)
    )
    .slice(0, Math.max(1, Math.min(20, limit)))
    .map(({ placementTotal, ...rival }) => withAvgPlacement(rival, placementTotal));

export interface RivalBoardEntry extends RivalSummary {
  /** true với tài khoản chưa từng chung series đã chốt; các số liệu đều bằng 0. */
  neverMet: boolean;
}

export interface RivalBoardPage {
  items: RivalBoardEntry[];
  total: number;
  metTotal: number;
  /** Số tài khoản chưa từng chung series đã chốt — không đổi theo bộ lọc tìm kiếm. */
  unmetTotal: number;
  page: number;
  pageSize: number;
}

export interface RivalBoardQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  /** 'met' = chỉ người đã gặp, 'unmet' = chỉ người chưa gặp; thiếu thì lấy tất cả. */
  only?: 'met' | 'unmet';
}

/** Bỏ dấu tiếng Việt để "thang" vẫn tìm ra "Thắng". */
const foldSearch = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Danh sách đối đầu đầy đủ cho tab Đối đầu: đã gặp sắp theo số lần gặp, chưa gặp xếp theo tên.
 * Thắng/thua vẫn theo kết quả series của đội, không so hạng từng cặp.
 */
export const buildRivalBoard = (
  rooms: any[],
  accounts: Map<string, { displayName: string; avatarUrl?: string }>,
  userId: string,
  query: RivalBoardQuery = {}
): RivalBoardPage => {
  const pageSize = Math.min(100, Math.max(1, Math.trunc(query.pageSize ?? 25)));
  const page = Math.max(0, Math.trunc(query.page ?? 0));
  const search = foldSearch(String(query.search || ''));
  const met = accumulateRivals(rooms, accounts, userId);
  const metIds = new Set(met.map((rival) => rival.opponentId));

  const unmet: Array<RivalAccumulation & { neverMet: boolean }> = [];
  for (const [id, profile] of accounts) {
    if (id === userId || metIds.has(id)) continue;
    unmet.push({ ...emptyRival(id, profile.displayName, profile.avatarUrl), neverMet: true });
  }

  const rows: Array<RivalAccumulation & { neverMet: boolean }> =
    query.only === 'unmet'
      ? unmet
      : query.only === 'met'
        ? met.map((rival) => ({ ...rival, neverMet: false }))
        : [...met.map((rival) => ({ ...rival, neverMet: false })), ...unmet];

  const filtered = search
    ? rows.filter((row) => foldSearch(row.displayName).includes(search))
    : rows;

  const sorted = filtered.sort(
    (a, b) =>
      Number(a.neverMet) - Number(b.neverMet) ||
      b.matches - a.matches ||
      a.displayName.localeCompare(b.displayName, 'vi') ||
      a.opponentId.localeCompare(b.opponentId)
  );

  return {
    items: sorted
      .slice(page * pageSize, page * pageSize + pageSize)
      .map(({ placementTotal, ...rival }) => ({
        ...withAvgPlacement(rival, placementTotal),
        neverMet: rival.neverMet,
      })),
    total: sorted.length,
    metTotal: met.length,
    unmetTotal: unmet.length,
    page,
    pageSize,
  };
};
