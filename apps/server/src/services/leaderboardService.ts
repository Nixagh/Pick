import { RankedMatch, SeriesRanking, SeriesTeamResult } from '@banpick/shared';
import { normalizePlayerName } from '../utils/playerName';

export interface ProfileLookup {
  profileId: string;
  canonicalName: string;
  displayName: string;
  avatarUrl?: string;
  claimStatus?: string;
}

export interface ManualRankingData {
  wins: number;
  losses: number;
  draws: number;
  points: number[];
  updatedAt?: Date | string | number;
}

export interface AccountInfo {
  id: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  profileId?: string;
  manualRanking?: ManualRankingData;
}

export interface AccountLookup {
  byId: Map<string, AccountInfo>;
  byName: Map<string, AccountInfo>;
}

export interface LeaderboardEntry {
  rank: number;
  playerKey: string;
  userId: string;
  profileId?: string;
  displayName: string;
  avatarUrl?: string;
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
}

export interface RecentMatchRecord {
  matchKey: string;
  roomCode?: string;
  rounds: number;
  points: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
  manual?: boolean;
}

interface SeriesRecord {
  roomId: string;
  roomCode?: string;
  playerId?: string;
  userId?: string;
  displayName: string;
  avatarUrl?: string;
  points: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  rounds: number;
  lockedAt: number;
}

interface PlayerHistory {
  account: AccountInfo;
  matches: RecentMatchRecord[];
}

interface PlayerWindowStats {
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
}

interface ManualCounts {
  wins: number;
  losses: number;
  draws: number;
  points: number[];
}

export const clampLeaderboardWindow = (value: number): number =>
  Math.min(Math.max(Math.trunc(value) || 5, 1), 20);

const manualCounts = (manual?: ManualRankingData): ManualCounts => ({
  wins: Math.max(0, Math.trunc(Number(manual?.wins) || 0)),
  losses: Math.max(0, Math.trunc(Number(manual?.losses) || 0)),
  draws: Math.max(0, Math.trunc(Number(manual?.draws) || 0)),
  points: Array.isArray(manual?.points)
    ? manual.points
        .map((point) => Number(point))
        .filter((point) => Number.isFinite(point))
        .slice(0, 5)
    : [],
});

const hasManualRanking = (manual?: ManualRankingData): boolean => {
  const counts = manualCounts(manual);
  return counts.wins + counts.losses + counts.draws > 0 || counts.points.length > 0;
};

export const buildAccountLookup = (users: any[], profiles: any[] = []): AccountLookup => {
  const profileByUserId = new Map<string, any>();
  for (const profile of profiles) {
    if (!profile?.userId || profile.claimStatus === 'MERGED') continue;
    profileByUserId.set(String(profile.userId), profile);
  }

  const byId = new Map<string, AccountInfo>();
  for (const user of users) {
    if (!user?.id || !user.username) continue;
    const userId = String(user.id);
    const profile = profileByUserId.get(userId);
    byId.set(userId, {
      id: userId,
      username: user.username,
      displayName: user.displayName || user.username,
      avatarUrl: profile?.avatarUrl || user.avatarUrl,
      profileId: profile?.id,
      manualRanking: user.manualRanking,
    });
  }

  const byName = new Map<string, AccountInfo>();
  const ambiguous = new Set<string>();
  const addName = (raw: unknown, account: AccountInfo) => {
    const key = normalizePlayerName(String(raw || ''));
    if (!key || ambiguous.has(key)) return;
    const existing = byName.get(key);
    if (existing && existing.id !== account.id) {
      byName.delete(key);
      ambiguous.add(key);
      return;
    }
    byName.set(key, account);
  };

  for (const account of byId.values()) {
    addName(account.displayName, account);
    addName(account.username, account);
    const profile = profileByUserId.get(account.id);
    if (!profile) continue;
    addName(profile.displayName, account);
    addName(profile.canonicalName, account);
    for (const alias of profile.aliases || []) addName(alias, account);
  }

  return { byId, byName };
};

const resolveSeriesResult = (
  teamId: string | undefined,
  winningTeamId: string | null | undefined,
  teamResults?: SeriesTeamResult[]
): 'WIN' | 'LOSS' | 'DRAW' | null => {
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

    const roomId = String(room?._id || room?.code || 'room');
    const roomCode = room?.code;
    const finalizedAt = Number(ranking.finalizedAt) || 0;
    const lockedAt =
      finalizedAt ||
      lockedMatches.reduce((max, match) => Math.max(max, Number(match.lockedAt) || 0), 0) ||
      Number(room?.matchSummary?.finishedAt) ||
      0;

    if (
      finalizedAt &&
      Array.isArray(ranking.playerResults) &&
      ranking.playerResults.length > 0
    ) {
      for (const player of ranking.playerResults) {
        if (!player?.displayName) continue;
        records.push({
          roomId,
          roomCode,
          playerId: player.playerId,
          userId: player.userId,
          displayName: player.displayName,
          avatarUrl: player.avatarUrl,
          points: Number(player.totalPoints) || 0,
          result: resolveSeriesResult(player.teamId, ranking.winningTeamId, ranking.teamResults),
          rounds: Number(player.matchesPlayed) || lockedMatches.length,
          lockedAt,
        });
      }
      continue;
    }

    // Dữ liệu cũ có thể thiếu playerResults dù đã khóa đủ 3 đợt: tự cộng điểm các đợt.
    if (lockedMatches.length < 3) continue;

    const players = new Map<
      string,
      {
        playerId?: string;
        userId?: string;
        displayName: string;
        avatarUrl?: string;
        teamId?: string;
        points: number;
        rounds: number;
      }
    >();
    const teamPoints = new Map<string, number>();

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

        if (entry.teamId) {
          teamPoints.set(
            entry.teamId,
            (teamPoints.get(entry.teamId) || 0) + (Number(entry.placement) || 0)
          );
        }
      }
    }

    let winningTeamId: string | null | undefined;
    if (teamPoints.size > 0) {
      const minPoints = Math.min(...teamPoints.values());
      const winners = [...teamPoints.entries()].filter(([, points]) => points === minPoints);
      winningTeamId = winners.length === 1 ? winners[0][0] : null;
    }

    for (const player of players.values()) {
      records.push({
        roomId,
        roomCode,
        playerId: player.playerId,
        userId: player.userId,
        displayName: player.displayName,
        avatarUrl: player.avatarUrl,
        points: player.points,
        result: resolveSeriesResult(player.teamId, winningTeamId),
        rounds: player.rounds,
        lockedAt,
      });
    }
  }

  return records;
};

const resolveAccount = (
  record: { playerId?: string; userId?: string; displayName?: string },
  accounts: AccountLookup
): AccountInfo | undefined => {
  // userId là khóa danh tính đã ghi khi khóa đợt xếp hạng: chính xác và không đổi theo tên.
  if (record.userId) {
    const byUser = accounts.byId.get(String(record.userId));
    if (byUser) return byUser;
  }
  if (record.playerId) {
    const direct = accounts.byId.get(String(record.playerId));
    if (direct) return direct;
  }
  return accounts.byName.get(normalizePlayerName(record.displayName || ''));
};

const toRecentMatch = (record: SeriesRecord): RecentMatchRecord => ({
  matchKey: record.roomId,
  roomCode: record.roomCode,
  rounds: record.rounds,
  points: record.points,
  result: record.result,
  lockedAt: record.lockedAt,
});

const manualRecords = (manual?: ManualRankingData): RecentMatchRecord[] =>
  manualCounts(manual).points.map((points, index) => ({
    matchKey: `manual:${index}`,
    rounds: 3,
    points,
    result: null,
    lockedAt: 0,
    manual: true,
  }));

export const aggregatePlayerWindow = (
  matches: RecentMatchRecord[],
  windowSize: number,
  manual?: ManualRankingData
): PlayerWindowStats => {
  const window = clampLeaderboardWindow(windowSize);
  const uniqueMatches = new Map<string, RecentMatchRecord>();
  for (const match of matches) {
    if (!match?.manual) uniqueMatches.set(match.matchKey, match);
  }

  const realMatches = [...uniqueMatches.values()];
  const counts = manualCounts(manual);
  const manualMatchCount = Math.max(
    counts.wins + counts.losses + counts.draws,
    counts.points.length
  );

  // Điểm nhập tay được xem là các trận cũ nhất; khi có trận thật mới chúng dần rời cửa sổ 5 trận.
  const recentMatches = [...realMatches, ...manualRecords(manual)]
    .sort((a, b) => b.lockedAt - a.lockedAt || a.matchKey.localeCompare(b.matchKey))
    .slice(0, window);
  const totalPoints = recentMatches.reduce((sum, match) => sum + match.points, 0);

  return {
    avgPoints: recentMatches.length
      ? Math.round((totalPoints / recentMatches.length) * 100) / 100
      : 0,
    windowMatches: recentMatches.length,
    totalMatches: realMatches.length + manualMatchCount,
    wins: realMatches.filter((match) => match.result === 'WIN').length + counts.wins,
    losses: realMatches.filter((match) => match.result === 'LOSS').length + counts.losses,
    draws: realMatches.filter((match) => match.result === 'DRAW').length + counts.draws,
    manualMatches: manualMatchCount,
    provisional: recentMatches.length < window,
    lastMatchAt: recentMatches.reduce((max, match) => Math.max(max, match.lockedAt), 0),
  };
};

const collectAccountHistories = (
  rooms: any[],
  accounts: AccountLookup
): Map<string, PlayerHistory> => {
  const histories = new Map<string, PlayerHistory>();

  const ensureHistory = (account: AccountInfo): PlayerHistory => {
    const existing = histories.get(account.id);
    if (existing) return existing;
    const history: PlayerHistory = { account, matches: [] };
    histories.set(account.id, history);
    return history;
  };

  for (const record of collectSeriesRecords(rooms)) {
    const account = resolveAccount(record, accounts);
    if (!account) continue;
    ensureHistory(account).matches.push(toRecentMatch(record));
  }

  for (const account of accounts.byId.values()) {
    if (hasManualRanking(account.manualRanking)) ensureHistory(account);
  }

  return histories;
};

export const buildLeaderboard = (
  rooms: any[],
  accounts: AccountLookup,
  windowSize = 5,
  limit = 50
): LeaderboardEntry[] => {
  const window = clampLeaderboardWindow(windowSize);
  const histories = collectAccountHistories(rooms, accounts);

  const entries: LeaderboardEntry[] = [...histories.values()].map((history) => ({
    rank: 0,
    playerKey: `account:${history.account.id}`,
    userId: history.account.id,
    profileId: history.account.profileId,
    displayName: history.account.displayName,
    avatarUrl: history.account.avatarUrl,
    ...aggregatePlayerWindow(history.matches, window, history.account.manualRanking),
  }));

  entries.sort(
    (a, b) =>
      a.avgPoints - b.avgPoints ||
      b.windowMatches - a.windowMatches ||
      a.displayName.localeCompare(b.displayName, 'vi')
  );

  return entries.slice(0, limit).map((entry, index) => ({ ...entry, rank: index + 1 }));
};

export interface ProfileStatsOptions {
  account?: AccountInfo;
  accounts?: AccountLookup;
}

export const buildProfileStats = (
  rooms: any[],
  names: string[],
  windowSize = 5,
  options: ProfileStatsOptions = {}
): PlayerWindowStats & { recentMatches: RecentMatchRecord[] } => {
  const nameKeys = new Set(names.map((name) => normalizePlayerName(name)).filter(Boolean));
  const matches: RecentMatchRecord[] = [];

  for (const record of collectSeriesRecords(rooms)) {
    let include = false;
    if (options.account) {
      const resolved = options.accounts ? resolveAccount(record, options.accounts) : undefined;
      include =
        (!!resolved && resolved.id === options.account.id) ||
        String(record.userId || '') === options.account.id ||
        String(record.playerId || '') === options.account.id ||
        (!options.accounts && nameKeys.has(normalizePlayerName(record.displayName)));
    } else {
      include = nameKeys.has(normalizePlayerName(record.displayName));
    }
    if (include) matches.push(toRecentMatch(record));
  }

  const stats = aggregatePlayerWindow(matches, windowSize, options.account?.manualRanking);
  const uniqueMatches = new Map<string, RecentMatchRecord>();
  for (const match of matches) uniqueMatches.set(match.matchKey, match);

  return {
    ...stats,
    recentMatches: [...uniqueMatches.values(), ...manualRecords(options.account?.manualRanking)]
      .sort((a, b) => b.lockedAt - a.lockedAt || a.matchKey.localeCompare(b.matchKey))
      .slice(0, 20),
  };
};

export interface CheatSheetRound {
  roundNumber: number;
  /** accountId -> placement (1 = tốt nhất) */
  placements: Record<string, number>;
}

export interface CheatSheetMatch {
  matchKey: string;
  roomCode: string;
  finishedAt: number;
  rounds: CheatSheetRound[];
}

export type CheatSheetPlayer = Omit<LeaderboardEntry, 'rank'>;

export interface CheatSheetOptions {
  windowSize?: number;
  limit?: number;
  from?: number;
  to?: number;
}

export interface CheatSheetResult {
  window: number;
  players: CheatSheetPlayer[];
  matches: CheatSheetMatch[];
}

const toTimestamp = (value: unknown): number => {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric;
  const parsed = new Date(String(value)).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

const collectCheatSheetMatches = (
  rooms: any[],
  accounts: AccountLookup
): CheatSheetMatch[] => {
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

    const rounds: CheatSheetRound[] = lockedMatches.map((match) => {
      const placements: Record<string, number> = {};
      for (const entry of match.entries) {
        const account = resolveAccount(entry, accounts);
        if (!account) continue;
        const placement = Number(entry.placement);
        if (!Number.isFinite(placement) || placement <= 0) continue;
        placements[account.id] = placement;
      }
      return { roundNumber: Number(match.roundNumber) || 0, placements };
    });

    const lastLockedAt = lockedMatches.reduce(
      (max, match) => Math.max(max, Number(match.lockedAt) || 0),
      0
    );
    const finishedAt =
      Number(ranking.finalizedAt) ||
      lastLockedAt ||
      toTimestamp(room?.matchSummary?.finishedAt) ||
      toTimestamp(room?.createdAt);

    matches.push({
      matchKey: String(room?._id || room?.code || `room-${matches.length}`),
      roomCode: String(room?.code || ''),
      finishedAt,
      rounds,
    });
  }

  return matches.sort(
    (a, b) => a.finishedAt - b.finishedAt || a.roomCode.localeCompare(b.roomCode)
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
  const window = clampLeaderboardWindow(options.windowSize ?? 5);
  const limit = Math.min(Math.max(Math.trunc(Number(options.limit)) || 5, 1), 50);
  const histories = collectAccountHistories(rooms, accounts);

  const players: CheatSheetPlayer[] = [...accounts.byId.values()].map((account) => {
    const history = histories.get(account.id);
    return {
      playerKey: `account:${account.id}`,
      userId: account.id,
      profileId: account.profileId,
      displayName: account.displayName,
      avatarUrl: account.avatarUrl,
      ...aggregatePlayerWindow(history?.matches || [], window, account.manualRanking),
    };
  });

  players.sort((a, b) => {
    const aHasWindow = a.windowMatches > 0 ? 0 : 1;
    const bHasWindow = b.windowMatches > 0 ? 0 : 1;
    return (
      aHasWindow - bHasWindow ||
      a.avgPoints - b.avgPoints ||
      b.windowMatches - a.windowMatches ||
      a.displayName.localeCompare(b.displayName, 'vi')
    );
  });

  const from = typeof options.from === 'number' && Number.isFinite(options.from) ? options.from : null;
  const to = typeof options.to === 'number' && Number.isFinite(options.to) ? options.to : null;
  const filteredMatches = collectCheatSheetMatches(rooms, accounts).filter((match) => {
    if (from !== null && match.finishedAt < from) return false;
    if (to !== null && match.finishedAt > to) return false;
    return true;
  });

  return {
    window,
    players,
    matches: filteredMatches.slice(-limit),
  };
};
