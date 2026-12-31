import { RankedMatch, SeriesRanking } from '@banpick/shared';
import { resolveAccount } from './accounts';
import { collectAccountHistories } from './histories';
import { aggregatePlayerWindow, clampLeaderboardWindow } from './stats';
import {
  AccountLookup,
  CheatSheetMatch,
  CheatSheetOptions,
  CheatSheetPlayer,
  CheatSheetResult,
  CheatSheetRound,
} from './types';

const toTimestamp = (value: unknown): number => {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric;
  const parsed = new Date(String(value)).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

const toRound = (match: RankedMatch, accounts: AccountLookup): CheatSheetRound => {
  const placements: Record<string, number> = {};
  for (const entry of match.entries) {
    const account = resolveAccount(entry, accounts);
    if (!account) continue;
    const placement = Number(entry.placement);
    if (!Number.isFinite(placement) || placement <= 0) continue;
    placements[account.id] = placement;
  }
  return { roundNumber: Number(match.roundNumber) || 0, placements };
};

const collectCheatSheetMatches = (rooms: any[], accounts: AccountLookup): CheatSheetMatch[] => {
  const matches: CheatSheetMatch[] = [];

  for (const room of rooms) {
    const ranking = room?.matchSummary?.ranking as SeriesRanking | undefined;
    if (!ranking || !Array.isArray(ranking.matches)) continue;

    const lockedMatches = (ranking.matches as RankedMatch[])
      .filter((match) => match?.status === 'LOCKED' && Array.isArray(match.entries))
      .sort((a, b) => Number(a.roundNumber) - Number(b.roundNumber))
      .slice(0, 3);
    // Chỉ hiển thị phòng đã hoàn tất đủ 3 đợt, giống cách tính điểm trung bình.
    if (lockedMatches.length < 3) continue;

    const lastLockedAt = lockedMatches.reduce(
      (max, match) => Math.max(max, Number(match.lockedAt) || 0),
      0
    );

    matches.push({
      matchKey: String(room?._id || room?.code || `room-${matches.length}`),
      roomCode: String(room?.code || ''),
      finishedAt:
        Number(ranking.finalizedAt) ||
        lastLockedAt ||
        toTimestamp(room?.matchSummary?.finishedAt) ||
        toTimestamp(room?.createdAt),
      rounds: lockedMatches.map((match) => toRound(match, accounts)),
    });
  }

  return matches.sort(
    (a, b) => a.finishedAt - b.finishedAt || a.roomCode.localeCompare(b.roomCode)
  );
};

const byCheatSheetRank = (a: CheatSheetPlayer, b: CheatSheetPlayer): number => {
  const aHasWindow = a.windowMatches > 0 ? 0 : 1;
  const bHasWindow = b.windowMatches > 0 ? 0 : 1;
  return (
    aHasWindow - bHasWindow ||
    a.avgPoints - b.avgPoints ||
    b.windowMatches - a.windowMatches ||
    a.displayName.localeCompare(b.displayName, 'vi')
  );
};

/**
 * Cheat sheet: toàn bộ tài khoản × các trận gần nhất.
 * Điểm trung bình luôn tính từ toàn bộ lịch sử; `from`/`to`/`limit` chỉ lọc các cột trận.
 */
export const buildCheatSheet = (
  rooms: any[],
  accounts: AccountLookup,
  options: CheatSheetOptions = {}
): CheatSheetResult => {
  const window =
    options.windowSize === undefined ? 5 : clampLeaderboardWindow(options.windowSize);
  const limit = Math.min(Math.max(Math.trunc(Number(options.limit)) || 5, 1), 50);
  const histories = collectAccountHistories(rooms, accounts);

  const players: CheatSheetPlayer[] = [...accounts.byId.values()]
    .map((account) => ({
      playerKey: `account:${account.id}`,
      userId: account.id,
      displayName: account.displayName,
      avatarUrl: account.avatarUrl,
      cosmetics: account.cosmetics,
      ...aggregatePlayerWindow(
        histories.get(account.id)?.matches || [],
        window,
        account.manualRanking
      ),
    }))
    .sort(byCheatSheetRank);

  const from =
    typeof options.from === 'number' && Number.isFinite(options.from) ? options.from : null;
  const to = typeof options.to === 'number' && Number.isFinite(options.to) ? options.to : null;
  const filteredMatches = collectCheatSheetMatches(rooms, accounts).filter((match) => {
    if (from !== null && match.finishedAt < from) return false;
    if (to !== null && match.finishedAt > to) return false;
    return true;
  });

  return { window, players, matches: filteredMatches.slice(-limit) };
};
