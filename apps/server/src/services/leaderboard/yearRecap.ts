import {
  isWithinSeasonRange,
  seasonYearOf,
  SEASON_TZ_OFFSET_MS,
  yearRangeOf,
  type BadgeView,
} from '@banpick/shared';
import { resolveAccount } from './accounts';
import { collectSeriesRecords } from './seriesRecords';
import {
  buildAccountProfileStats,
  buildPlacementMap,
  countPlacementSeries,
} from './placements';
import { filterRoomsBySeasonRange } from './seasonScope';
import type { AccountLookup } from './types';
import type { SeriesRecord } from './types';

export interface YearRecapStandingRow {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  avgPoints: number;
  matches: number;
}

export interface YearRecapSeriesRef {
  roomCode: string;
  lockedAt: number;
  spread: number;
  winnerName?: string;
}

export interface YearRecapLeader {
  userId?: string;
  displayName: string;
  value: number;
}

export interface YearGroupRecap {
  year: number;
  totalSeries: number;
  totalPlayers: number;
  totalRounds: number;
  betSeries: number;
  championLeaders: YearRecapLeader[];
  betKing: YearRecapLeader | null;
  longestStreak: YearRecapLeader | null;
  mostActive: YearRecapLeader | null;
  busiestMonth: { month: number; series: number } | null;
  monthly: { month: number; series: number }[];
  topStandings: YearRecapStandingRow[];
  biggestBlowout: YearRecapSeriesRef | null;
  closestSeries: YearRecapSeriesRef | null;
}

export interface YearPersonalRecap {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  avgPoints: number;
  avgPlacement: number;
  bestPlacement: number;
  worstPlacement: number;
  top3Count: number;
  podiumRate: number;
  placementCounts: Record<string, number>;
  longestWinStreak: number;
  rank: number | null;
  participants: number;
  monthly: { month: number; matches: number; avgPlacement: number }[];
  badges: BadgeView[];
}

const monthOf = (ts: number): number => new Date(ts + SEASON_TZ_OFFSET_MS).getUTCMonth();

const round2 = (value: number): number => Math.round(value * 100) / 100;

const emptyMonthlySeries = (): { month: number; series: number }[] =>
  Array.from({ length: 12 }, (_, month) => ({ month, series: 0 }));

const emptyMonthlyPersonal = (): { month: number; matches: number; avgPlacement: number }[] =>
  Array.from({ length: 12 }, (_, month) => ({ month, matches: 0, avgPlacement: 0 }));

/** Các năm có ít nhất một series đã chốt, mới nhất trước — để chuyển mốc trên trang recap. */
export const listRecapYears = (rooms: any[]): number[] => {
  const years = new Set<number>();
  for (const record of collectSeriesRecords(rooms)) {
    if (record.lockedAt > 0) years.add(seasonYearOf(record.lockedAt));
  }
  return [...years].sort((a, b) => b - a);
};

interface ResolvedRecord {
  key: string;
  userId?: string;
  displayName: string;
  avatarUrl?: string;
  record: SeriesRecord;
}

const resolveRecord = (record: SeriesRecord, accounts: AccountLookup): ResolvedRecord => {
  const account = resolveAccount(record, accounts);
  return {
    key: account?.id || `name:${String(record.displayName || '').trim().toLowerCase()}`,
    userId: account?.id,
    displayName: account?.displayName || record.displayName || 'Người chơi',
    avatarUrl: account?.avatarUrl,
    record,
  };
};

/** Bảng xếp hạng cuối năm: trung bình điểm toàn bộ series của năm, thấp hơn xếp trên. */
const standingsOf = (records: ResolvedRecord[]): YearRecapStandingRow[] => {
  const totals = new Map<string, { userId?: string; displayName: string; avatarUrl?: string; sum: number; count: number }>();
  for (const item of records) {
    const current = totals.get(item.key) || {
      userId: item.userId,
      displayName: item.displayName,
      avatarUrl: item.avatarUrl,
      sum: 0,
      count: 0,
    };
    current.sum += Number(item.record.points) || 0;
    current.count += 1;
    totals.set(item.key, current);
  }
  const rows = [...totals.values()]
    .map((entry) => ({
      key: '',
      userId: entry.userId,
      displayName: entry.displayName,
      avatarUrl: entry.avatarUrl,
      avgPoints: round2(entry.sum / Math.max(1, entry.count)),
      matches: entry.count,
    }))
    .sort(
      (a, b) =>
        a.avgPoints - b.avgPoints ||
        b.matches - a.matches ||
        a.displayName.localeCompare(b.displayName, 'vi'),
    );
  return rows.map((row, index) => ({
    rank: index + 1,
    userId: row.userId || `name:${row.displayName.toLowerCase()}`,
    displayName: row.displayName,
    ...(row.avatarUrl ? { avatarUrl: row.avatarUrl } : {}),
    avgPoints: row.avgPoints,
    matches: row.matches,
  }));
};

const leaderOf = (map: Map<string, YearRecapLeader>): YearRecapLeader | null => {
  const list = [...map.values()].sort(
    (a, b) => b.value - a.value || a.displayName.localeCompare(b.displayName, 'vi'),
  );
  return list[0] ? { ...list[0] } : null;
};

const leadersOf = (map: Map<string, YearRecapLeader>, limit: number): YearRecapLeader[] =>
  [...map.values()]
    .sort((a, b) => b.value - a.value || a.displayName.localeCompare(b.displayName, 'vi'))
    .slice(0, limit)
    .map((entry) => ({ ...entry }));

/**
 * Recap năm của cả hội, gom theo năm dương lịch (UTC+7) độc lập với việc admin
 * có cắt mùa thủ công hay không.
 */
/** Ánh xạ roomId → kèo + đội thắng, dựng từ truy vấn riêng vì nguồn ranking không select `bets`. */
export const buildBetsByRoom = (
  rooms: any[],
): Map<string, { bets: any[]; winnerTeamId: string | null }> => {
  const map = new Map<string, { bets: any[]; winnerTeamId: string | null }>();
  for (const room of rooms || []) {
    const bets = Array.isArray(room?.bets) ? room.bets : [];
    if (bets.length === 0) continue;
    const key = String(room?._id || room?.code || 'room');
    const winner = room?.matchSummary?.ranking?.winningTeamId;
    map.set(key, { bets, winnerTeamId: typeof winner === 'string' ? winner : null });
  }
  return map;
};

export const buildYearGroupRecap = (
  rooms: any[],
  accounts: AccountLookup,
  year: number,
  betsByRoom?: Map<string, { bets: any[]; winnerTeamId: string | null }>,
): YearGroupRecap => {
  const range = yearRangeOf(year);
  const resolved = collectSeriesRecords(rooms)
    .filter((record) => isWithinSeasonRange(record.lockedAt, range))
    .map((record) => resolveRecord(record, accounts));

  const roomsById = new Map<string, any>();
  for (const room of rooms) roomsById.set(String(room?._id || room?.code || 'room'), room);

  const recordsByRoom = new Map<string, ResolvedRecord[]>();
  for (const item of resolved) {
    const list = recordsByRoom.get(item.record.roomId) || [];
    list.push(item);
    recordsByRoom.set(item.record.roomId, list);
  }

  const monthly = emptyMonthlySeries();
  const players = new Set<string>();
  const championCounts = new Map<string, YearRecapLeader>();
  const betWins = new Map<string, YearRecapLeader>();
  const matchesByPlayer = new Map<string, YearRecapLeader>();
  const winStreaks = new Map<string, { leader: YearRecapLeader; current: number }>();
  let totalRounds = 0;
  let betSeries = 0;
  let biggestBlowout: YearRecapSeriesRef | null = null;
  let closestSeries: YearRecapSeriesRef | null = null;

  for (const item of resolved) {
    players.add(item.key);
    const active = matchesByPlayer.get(item.key) || {
      ...(item.userId ? { userId: item.userId } : {}),
      displayName: item.displayName,
      value: 0,
    };
    active.value += 1;
    matchesByPlayer.set(item.key, active);
  }

  for (const [roomId, items] of recordsByRoom) {
    const lockedAt = items[0]?.record.lockedAt || 0;
    totalRounds += Number(items[0]?.record.rounds) || 0;
    monthly[monthOf(lockedAt)].series += 1;

    // Hạng 1 của phòng: điểm thấp nhất duy nhất; đồng điểm thì không tính ai.
    const minPoints = Math.min(...items.map((item) => Number(item.record.points) || 0));
    const winners = items.filter((item) => (Number(item.record.points) || 0) === minPoints);
    if (winners.length === 1) {
      const winner = winners[0];
      const current = championCounts.get(winner.key) || {
        ...(winner.userId ? { userId: winner.userId } : {}),
        displayName: winner.displayName,
        value: 0,
      };
      current.value += 1;
      championCounts.set(winner.key, current);
    }

    // Chuỗi thắng liên tiếp theo trục thời gian của từng người trong năm.
    for (const item of items.sort((a, b) => a.record.lockedAt - b.record.lockedAt)) {
      const streak = winStreaks.get(item.key) || {
        leader: {
          ...(item.userId ? { userId: item.userId } : {}),
          displayName: item.displayName,
          value: 0,
        },
        current: 0,
      };
      if (item.record.result === 'WIN') {
        streak.current += 1;
        streak.leader.value = Math.max(streak.leader.value, streak.current);
      } else {
        streak.current = 0;
      }
      winStreaks.set(item.key, streak);
    }

    const room = roomsById.get(roomId);
    const betInfo = betsByRoom?.get(roomId);
    const bets: any[] = betInfo
      ? betInfo.bets
      : Array.isArray(room?.bets)
        ? room.bets
        : [];
    const winnerTeamId = betInfo ? betInfo.winnerTeamId : room?.matchSummary?.ranking?.winningTeamId;
    if (bets.length > 0) betSeries += 1;
    if (typeof winnerTeamId === 'string') {
      for (const bet of bets) {
        if (bet?.teamId !== winnerTeamId) continue;
        const key = bet.userId
          ? String(bet.userId)
          : `name:${String(bet.displayName || '').trim().toLowerCase()}`;
        const current = betWins.get(key) || {
          ...(bet.userId ? { userId: String(bet.userId) } : {}),
          displayName: String(bet.displayName || 'Người chơi'),
          value: 0,
        };
        current.value += 1;
        betWins.set(key, current);
      }
    }

    const teamResults: any[] = Array.isArray(room?.matchSummary?.ranking?.teamResults)
      ? room.matchSummary.ranking.teamResults
      : [];
    if (teamResults.length >= 2) {
      const totals = teamResults.map((team) => Number(team.totalPoints) || 0);
      const spread = round2(Math.max(...totals) - Math.min(...totals));
      const lowest = Math.min(...totals);
      const winnerTeam =
        teamResults.find((team) => team.rank === 1) ||
        teamResults.find((team) => (Number(team.totalPoints) || 0) === lowest);
      const ref: YearRecapSeriesRef = {
        roomCode: String(room?.code || roomId),
        lockedAt,
        spread,
        ...(winnerTeam?.teamName ? { winnerName: String(winnerTeam.teamName) } : {}),
      };
      if (!biggestBlowout || spread > biggestBlowout.spread) biggestBlowout = ref;
      if (!closestSeries || spread < closestSeries.spread) closestSeries = ref;
    }
  }

  const streakMap = new Map<string, YearRecapLeader>();
  for (const [key, streak] of winStreaks) streakMap.set(key, { ...streak.leader });

  const busiest = monthly.reduce((best, entry) => (entry.series > best.series ? entry : best), monthly[0]);
  const standings = standingsOf(resolved);

  return {
    year,
    totalSeries: recordsByRoom.size,
    totalPlayers: players.size,
    totalRounds,
    betSeries,
    championLeaders: leadersOf(championCounts, 3),
    betKing: leaderOf(betWins),
    longestStreak: leaderOf(streakMap),
    mostActive: leaderOf(matchesByPlayer),
    busiestMonth: busiest && busiest.series > 0 ? { ...busiest } : null,
    monthly,
    topStandings: standings.slice(0, 5),
    biggestBlowout,
    closestSeries,
  };
};

/** Recap năm của một người; trả về `null` khi người đó không có series nào trong năm. */
export const buildYearPersonalRecap = (
  rooms: any[],
  accounts: AccountLookup,
  year: number,
  userId: string,
  badges: BadgeView[],
): YearPersonalRecap | null => {
  const range = yearRangeOf(year);
  const account = accounts.byId.get(userId);
  const resolved = collectSeriesRecords(rooms)
    .filter((record) => isWithinSeasonRange(record.lockedAt, range))
    .map((record) => resolveRecord(record, accounts));

  const own = resolved.filter((item) => item.key === userId);
  if (own.length === 0) return null;

  const yearRooms = filterRoomsBySeasonRange(rooms, range);
  const placements = buildPlacementMap(yearRooms);
  const totalSeries = countPlacementSeries(placements);
  const profile = buildAccountProfileStats(placements, userId, {
    totalSeries,
    formSize: 12,
  });

  const wins = own.filter((item) => item.record.result === 'WIN').length;
  const losses = own.filter((item) => item.record.result === 'LOSS').length;
  const draws = own.filter((item) => item.record.result === 'DRAW').length;
  const totalPoints = own.reduce((sum, item) => sum + (Number(item.record.points) || 0), 0);
  const avgPoints = round2(totalPoints / own.length);

  const standings = standingsOf(resolved);
  const standing = standings.find((row) => row.userId === userId);

  const monthly = emptyMonthlyPersonal();
  const byMonth = new Map<number, { matches: number; placementSum: number }>();
  for (const match of placements.get(userId)?.matches || []) {
    if (!isWithinSeasonRange(match.lockedAt, range)) continue;
    const month = monthOf(match.lockedAt);
    const bucket = byMonth.get(month) || { matches: 0, placementSum: 0 };
    bucket.matches += 1;
    bucket.placementSum += Number(match.placement) || 0;
    byMonth.set(month, bucket);
  }
  for (const [month, bucket] of byMonth) {
    monthly[month] = {
      month,
      matches: bucket.matches,
      avgPlacement: bucket.matches > 0 ? round2(bucket.placementSum / bucket.matches) : 0,
    };
  }

  const inYear = (ts?: number): boolean =>
    typeof ts === 'number' && ts >= range.start && ts < range.end;

  return {
    userId,
    displayName: account?.displayName || own[0].displayName || 'Người chơi',
    ...(account?.avatarUrl ? { avatarUrl: account.avatarUrl } : {}),
    matches: own.length,
    wins,
    losses,
    draws,
    winRate: profile.winRate,
    avgPoints,
    avgPlacement: profile.avgPlacement,
    bestPlacement: profile.bestPlacement,
    worstPlacement: profile.worstPlacement,
    top3Count: profile.top3Count,
    podiumRate: profile.podiumRate,
    placementCounts: profile.placementCounts,
    longestWinStreak: profile.longestWinStreak,
    rank: standing?.rank ?? null,
    participants: standings.length,
    monthly,
    badges: badges.filter((badge) => inYear(badge.awardedAt)),
  };
};
