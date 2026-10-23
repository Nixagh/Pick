import { RankedMatch, SeriesRanking } from '@banpick/shared';
import { normalizePlayerName } from '../utils/playerName';

export interface ProfileLookup {
  profileId: string;
  canonicalName: string;
  displayName: string;
  avatarUrl?: string;
  claimStatus?: string;
}

export interface LeaderboardEntry {
  rank: number;
  playerKey: string;
  profileId?: string;
  displayName: string;
  avatarUrl?: string;
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  provisional: boolean;
  lastMatchAt: number;
  claimStatus?: string;
}

export interface RecentMatchRecord {
  matchKey: string;
  roomCode?: string;
  roundNumber?: number;
  points: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
}

interface PlayerHistory {
  displayName: string;
  avatarUrl?: string;
  lastMatchAt: number;
  matches: RecentMatchRecord[];
}

interface PlayerWindowStats {
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  provisional: boolean;
  lastMatchAt: number;
}

export const clampLeaderboardWindow = (value: number): number =>
  Math.min(Math.max(Math.trunc(value) || 5, 1), 20);

export const collectMatchHistory = (rooms: any[]): Map<string, PlayerHistory> => {
  const histories = new Map<string, PlayerHistory>();

  for (const room of rooms) {
    const ranking: SeriesRanking | undefined = room?.matchSummary?.ranking;
    if (!ranking || !Array.isArray(ranking.matches)) continue;

    for (const match of ranking.matches as RankedMatch[]) {
      if (match?.status !== 'LOCKED' || !Array.isArray(match.entries)) continue;

      const lockedAt = Number(match.lockedAt) || Number(room?.matchSummary?.finishedAt) || 0;
      const matchKey = `${room?.code || room?._id || 'room'}:${match.roundNumber}:${lockedAt}`;
      const resultByTeam = new Map<string, 'WIN' | 'LOSS' | 'DRAW'>(
        (match.teamResults || []).map((teamResult) => [teamResult.teamId, teamResult.result])
      );

      for (const entry of match.entries) {
        const playerKey = normalizePlayerName(entry.displayName);
        if (!playerKey) continue;

        const history: PlayerHistory = histories.get(playerKey) || {
          displayName: entry.displayName,
          avatarUrl: entry.avatarUrl,
          lastMatchAt: 0,
          matches: [],
        };

        if (lockedAt >= history.lastMatchAt) {
          history.displayName = entry.displayName || history.displayName;
          history.avatarUrl = entry.avatarUrl || history.avatarUrl;
          history.lastMatchAt = lockedAt;
        }

        history.matches.push({
          matchKey,
          roomCode: room?.code,
          roundNumber: match.roundNumber,
          points: Number.isFinite(entry.placement) ? entry.placement : 0,
          result: entry.teamId ? resultByTeam.get(entry.teamId) || null : null,
          lockedAt,
        });
        histories.set(playerKey, history);
      }
    }
  }

  return histories;
};

export const aggregatePlayerWindow = (
  matches: RecentMatchRecord[],
  windowSize: number
): PlayerWindowStats => {
  const window = clampLeaderboardWindow(windowSize);
  const uniqueMatches = new Map<string, RecentMatchRecord>();
  for (const match of matches) uniqueMatches.set(match.matchKey, match);

  const recentMatches = [...uniqueMatches.values()]
    .sort((a, b) => b.lockedAt - a.lockedAt)
    .slice(0, window);
  const totalPoints = recentMatches.reduce((sum, match) => sum + match.points, 0);

  return {
    avgPoints: recentMatches.length
      ? Math.round((totalPoints / recentMatches.length) * 100) / 100
      : 0,
    windowMatches: recentMatches.length,
    totalMatches: uniqueMatches.size,
    wins: recentMatches.filter((match) => match.result === 'WIN').length,
    losses: recentMatches.filter((match) => match.result === 'LOSS').length,
    draws: recentMatches.filter((match) => match.result === 'DRAW').length,
    provisional: recentMatches.length < window,
    lastMatchAt: recentMatches.reduce((max, match) => Math.max(max, match.lockedAt), 0),
  };
};

export const buildLeaderboard = (
  rooms: any[],
  windowSize = 5,
  limit = 50,
  profilesByKey?: Map<string, ProfileLookup>
): LeaderboardEntry[] => {
  const window = clampLeaderboardWindow(windowSize);
  const histories = collectMatchHistory(rooms);

  const grouped = new Map<
    string,
    {
      playerKey: string;
      profileId?: string;
      displayName: string;
      avatarUrl?: string;
      claimStatus?: string;
      matches: RecentMatchRecord[];
    }
  >();

  for (const [playerKey, history] of histories) {
    const profile = profilesByKey?.get(playerKey);
    const groupKey = profile?.profileId || `name:${playerKey}`;
    const group = grouped.get(groupKey) || {
      playerKey: profile?.canonicalName || playerKey,
      profileId: profile?.profileId,
      displayName: profile?.displayName || history.displayName,
      avatarUrl: profile?.avatarUrl || history.avatarUrl,
      claimStatus: profile?.claimStatus,
      matches: [],
    };

    group.matches.push(...history.matches);
    if (!group.avatarUrl) group.avatarUrl = history.avatarUrl;
    grouped.set(groupKey, group);
  }

  const entries: LeaderboardEntry[] = [...grouped.values()].map((group) => ({
    rank: 0,
    playerKey: group.playerKey,
    profileId: group.profileId,
    displayName: group.displayName,
    avatarUrl: group.avatarUrl,
    claimStatus: group.claimStatus,
    ...aggregatePlayerWindow(group.matches, window),
  }));

  entries.sort(
    (a, b) =>
      a.avgPoints - b.avgPoints ||
      b.windowMatches - a.windowMatches ||
      a.displayName.localeCompare(b.displayName, 'vi')
  );

  return entries.slice(0, limit).map((entry, index) => ({ ...entry, rank: index + 1 }));
};

export const buildProfileStats = (
  rooms: any[],
  names: string[],
  windowSize = 5
): PlayerWindowStats & { recentMatches: RecentMatchRecord[] } => {
  const histories = collectMatchHistory(rooms);
  const matches: RecentMatchRecord[] = [];

  for (const name of names) {
    const history = histories.get(normalizePlayerName(name));
    if (history) matches.push(...history.matches);
  }

  const stats = aggregatePlayerWindow(matches, windowSize);
  const uniqueMatches = new Map<string, RecentMatchRecord>();
  for (const match of matches) uniqueMatches.set(match.matchKey, match);

  return {
    ...stats,
    recentMatches: [...uniqueMatches.values()]
      .sort((a, b) => b.lockedAt - a.lockedAt)
      .slice(0, 20),
  };
};
