import type { BadgeDefinitionView, BadgeView } from '@banpick/shared';
import { resolveAccount } from './accounts';
import { collectAccountHistories } from './histories';
import { collectSeriesRecords, countFinalizedSeries } from './seriesRecords';
import {
  aggregatePlayerWindow,
  byMatchRecency,
  clampLeaderboardWindow,
  manualRecords,
  toRecentMatch,
  uniqueRealMatches,
} from './stats';
import {
  AccountInfo,
  AccountLookup,
  LeaderboardEntry,
  LeaderboardSort,
  LeaderboardViewResult,
  PlayerWindowStats,
  RecentMatchRecord,
} from './types';

const toEntry = (
  account: AccountInfo,
  matches: RecentMatchRecord[],
  window: number | null,
  seriesTotal: number
): Omit<LeaderboardEntry, 'rank'> => ({
  playerKey: `account:${account.id}`,
  userId: account.id,
  displayName: account.displayName,
  avatarUrl: account.avatarUrl,
  cosmetics: account.cosmetics,
  ...aggregatePlayerWindow(matches, window, account.manualRanking, seriesTotal),
});

const byLeaderboardRank = (a: Omit<LeaderboardEntry, 'rank'>, b: Omit<LeaderboardEntry, 'rank'>) =>
  a.avgPoints - b.avgPoints ||
  b.windowMatches - a.windowMatches ||
  a.displayName.localeCompare(b.displayName, 'vi');

const sortValue = (entry: Omit<LeaderboardEntry, 'rank'>, key: LeaderboardSort['key']): number => {
  if (key === 'wins') return entry.wins;
  if (key === 'losses') return entry.losses;
  if (key === 'draws') return entry.draws;
  if (key === 'skipped') return entry.skipped;
  if (key === 'matches') return entry.totalMatches;
  return entry.avgPoints;
};

export interface BuildLeaderboardOptions {
  /** null = toàn bộ trận; bỏ trống thì giữ mặc định 5 như trước. */
  windowSize?: number | null;
  limit?: number;
  sort?: LeaderboardSort;
  badgesByUser?: Map<string, BadgeView[]>;
  badgeCatalog?: BadgeDefinitionView[];
}

export const buildLeaderboardView = (
  rooms: any[],
  accounts: AccountLookup,
  options: BuildLeaderboardOptions = {}
): LeaderboardViewResult => {
  const window =
    options.windowSize === undefined ? 5 : clampLeaderboardWindow(options.windowSize);
  const limit = Math.max(1, Math.trunc(options.limit ?? 50));
  const sort = options.sort ?? { key: 'avg', order: 'asc' };
  const histories = collectAccountHistories(rooms, accounts);
  const seriesTotal = countFinalizedSeries(rooms);

  const entries = [...histories.values()].map((history) =>
    toEntry(history.account, history.matches, window, seriesTotal)
  );

  const rankedByDefault = [...entries].sort(byLeaderboardRank);
  const rankByUser = new Map(
    rankedByDefault.map((entry, index) => [entry.userId, index + 1])
  );
  const sortDirection = sort.order === 'desc' ? -1 : 1;
  const sorted = [...rankedByDefault].sort(
    (a, b) =>
      sortDirection * (sortValue(a, sort.key) - sortValue(b, sort.key)) ||
      (rankByUser.get(a.userId) || 0) - (rankByUser.get(b.userId) || 0)
  );

  const players = sorted.slice(0, limit).map((entry) => ({
    ...entry,
    rank: rankByUser.get(entry.userId) || 0,
    badges: options.badgesByUser?.get(entry.userId) || [],
  }));

  return {
    players,
    badges: options.badgeCatalog || [],
    total: entries.length,
    seriesTotal,
    window,
    sort,
  };
};

export const buildLeaderboard = (
  rooms: any[],
  accounts: AccountLookup,
  windowSize = 5,
  limit = 50
): LeaderboardEntry[] => buildLeaderboardView(rooms, accounts, { windowSize, limit }).players;

export const buildAccountStats = (
  rooms: any[],
  account: AccountInfo,
  accounts: AccountLookup,
  windowSize: number | null = 5
): PlayerWindowStats & { recentMatches: RecentMatchRecord[] } => {
  const records = collectSeriesRecords(rooms);
  const seriesTotal = new Set(records.map((record) => record.roomId)).size;
  const matches: RecentMatchRecord[] = [];

  for (const record of records) {
    const resolved = resolveAccount(record, accounts);
    if (resolved && resolved.id === account.id) matches.push(toRecentMatch(record));
  }

  return {
    ...aggregatePlayerWindow(matches, windowSize, account.manualRanking, seriesTotal),
    recentMatches: [...uniqueRealMatches(matches), ...manualRecords(account.manualRanking)]
      .sort(byMatchRecency)
      .slice(0, 20),
  };
};
