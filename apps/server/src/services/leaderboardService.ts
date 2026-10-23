import { RankedMatch, SeriesRanking } from '@banpick/shared';

export interface LeaderboardEntry {
  rank: number;
  playerKey: string;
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
}

interface MatchRecord {
  points: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
}

interface PlayerHistory {
  displayName: string;
  avatarUrl?: string;
  lastMatchAt: number;
  matches: MatchRecord[];
}

export const normalizePlayerName = (name?: string | null): string =>
  (name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export const clampLeaderboardWindow = (value: number): number =>
  Math.min(Math.max(Math.trunc(value) || 5, 1), 20);

export const buildLeaderboard = (
  rooms: any[],
  windowSize = 5,
  limit = 50
): LeaderboardEntry[] => {
  const window = clampLeaderboardWindow(windowSize);
  const histories = new Map<string, PlayerHistory>();

  for (const room of rooms) {
    const ranking: SeriesRanking | undefined = room?.matchSummary?.ranking;
    if (!ranking || !Array.isArray(ranking.matches)) continue;

    for (const match of ranking.matches as RankedMatch[]) {
      if (match?.status !== 'LOCKED' || !Array.isArray(match.entries)) continue;

      const lockedAt = Number(match.lockedAt) || Number(room?.matchSummary?.finishedAt) || 0;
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
          points: Number.isFinite(entry.placement) ? entry.placement : 0,
          result: entry.teamId ? resultByTeam.get(entry.teamId) || null : null,
          lockedAt,
        });
        histories.set(playerKey, history);
      }
    }
  }

  const entries: LeaderboardEntry[] = [...histories.entries()].map(([playerKey, history]) => {
    const recentMatches = [...history.matches]
      .sort((a, b) => b.lockedAt - a.lockedAt)
      .slice(0, window);
    const totalPoints = recentMatches.reduce((sum, match) => sum + match.points, 0);

    return {
      rank: 0,
      playerKey,
      displayName: history.displayName,
      avatarUrl: history.avatarUrl,
      avgPoints: recentMatches.length
        ? Math.round((totalPoints / recentMatches.length) * 100) / 100
        : 0,
      windowMatches: recentMatches.length,
      totalMatches: history.matches.length,
      wins: recentMatches.filter((match) => match.result === 'WIN').length,
      losses: recentMatches.filter((match) => match.result === 'LOSS').length,
      draws: recentMatches.filter((match) => match.result === 'DRAW').length,
      provisional: recentMatches.length < window,
      lastMatchAt: history.lastMatchAt,
    };
  });

  entries.sort(
    (a, b) =>
      a.avgPoints - b.avgPoints ||
      b.windowMatches - a.windowMatches ||
      a.displayName.localeCompare(b.displayName, 'vi')
  );

  return entries.slice(0, limit).map((entry, index) => ({ ...entry, rank: index + 1 }));
};
