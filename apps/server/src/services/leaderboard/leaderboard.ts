import { resolveAccount } from './accounts';
import { collectAccountHistories } from './histories';
import { collectSeriesRecords } from './seriesRecords';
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
  PlayerWindowStats,
  RecentMatchRecord,
} from './types';

const toEntry = (
  account: AccountInfo,
  matches: RecentMatchRecord[],
  window: number
): Omit<LeaderboardEntry, 'rank'> => ({
  playerKey: `account:${account.id}`,
  userId: account.id,
  displayName: account.displayName,
  avatarUrl: account.avatarUrl,
  ...aggregatePlayerWindow(matches, window, account.manualRanking),
});

const byLeaderboardRank = (a: Omit<LeaderboardEntry, 'rank'>, b: Omit<LeaderboardEntry, 'rank'>) =>
  a.avgPoints - b.avgPoints ||
  b.windowMatches - a.windowMatches ||
  a.displayName.localeCompare(b.displayName, 'vi');

export const buildLeaderboard = (
  rooms: any[],
  accounts: AccountLookup,
  windowSize = 5,
  limit = 50
): LeaderboardEntry[] => {
  const window = clampLeaderboardWindow(windowSize);
  const histories = collectAccountHistories(rooms, accounts);

  const entries = [...histories.values()].map((history) =>
    toEntry(history.account, history.matches, window)
  );

  return entries
    .sort(byLeaderboardRank)
    .slice(0, limit)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
};

export const buildAccountStats = (
  rooms: any[],
  account: AccountInfo,
  accounts: AccountLookup,
  windowSize = 5
): PlayerWindowStats & { recentMatches: RecentMatchRecord[] } => {
  const matches: RecentMatchRecord[] = [];

  for (const record of collectSeriesRecords(rooms)) {
    const resolved = resolveAccount(record, accounts);
    if (resolved && resolved.id === account.id) matches.push(toRecentMatch(record));
  }

  return {
    ...aggregatePlayerWindow(matches, windowSize, account.manualRanking),
    recentMatches: [...uniqueRealMatches(matches), ...manualRecords(account.manualRanking)]
      .sort(byMatchRecency)
      .slice(0, 20),
  };
};
