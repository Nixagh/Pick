import {
  ManualCounts,
  ManualRankingData,
  PlayerWindowStats,
  RecentMatchRecord,
  SeriesRecord,
} from './types';

export const TIER_WINDOW_DEFAULT = 5;

/**
 * Cửa sổ tính điểm trung bình/tier: `null` nghĩa là toàn bộ trận (cấu hình "ALL" của admin).
 * Số hợp lệ vẫn kẹp trong 1..20 như trước để giữ hành vi ?window= cũ.
 */
export const clampLeaderboardWindow = (value: number | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(value)) return TIER_WINDOW_DEFAULT;
  return Math.min(Math.max(Math.trunc(value) || TIER_WINDOW_DEFAULT, 1), 20);
};

export const manualCounts = (manual?: ManualRankingData): ManualCounts => ({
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

export const hasManualRanking = (manual?: ManualRankingData): boolean => {
  const counts = manualCounts(manual);
  return counts.wins + counts.losses + counts.draws > 0 || counts.points.length > 0;
};

/** Điểm nhập tay được ghi thành các trận ảo để chung công thức tính trung bình. */
export const manualRecords = (manual?: ManualRankingData): RecentMatchRecord[] =>
  manualCounts(manual).points.map((points, index) => ({
    matchKey: `manual:${index}`,
    rounds: 3,
    points,
    result: null,
    lockedAt: 0,
    manual: true,
  }));

export const toRecentMatch = (record: SeriesRecord): RecentMatchRecord => ({
  matchKey: record.roomId,
  roomCode: record.roomCode,
  rounds: record.rounds,
  points: record.points,
  result: record.result,
  lockedAt: record.lockedAt,
  isCaptain: record.isCaptain,
  isHost: record.isHost,
  teamCount: record.teamCount,
});

const byRecency = (a: RecentMatchRecord, b: RecentMatchRecord): number =>
  b.lockedAt - a.lockedAt || a.matchKey.localeCompare(b.matchKey);

export const byMatchRecency = byRecency;

export const uniqueRealMatches = (matches: RecentMatchRecord[]): RecentMatchRecord[] => {
  const unique = new Map<string, RecentMatchRecord>();
  for (const match of matches) {
    if (!match?.manual) unique.set(match.matchKey, match);
  }
  return [...unique.values()];
};

export const aggregatePlayerWindow = (
  matches: RecentMatchRecord[],
  windowSize: number | null,
  manual?: ManualRankingData,
  seriesTotal = 0
): PlayerWindowStats => {
  const window = clampLeaderboardWindow(windowSize);
  const realMatches = uniqueRealMatches(matches);
  const counts = manualCounts(manual);
  const manualMatchCount = Math.max(counts.wins + counts.losses + counts.draws, counts.points.length);

  // Điểm nhập tay được xem là các trận cũ nhất; khi có trận thật mới chúng dần rời cửa sổ.
  // Cửa sổ "toàn bộ trận" (null) lấy hết, không còn khái niệm tạm thời.
  const allMatches = [...realMatches, ...manualRecords(manual)].sort(byRecency);
  const recentMatches = window === null ? allMatches : allMatches.slice(0, window);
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
    // Chỉ đếm series thật vì kèo nhập tay không thuộc "tổng trận toàn hệ thống" nào.
    skipped: seriesTotal > 0 ? Math.max(0, seriesTotal - realMatches.length) : 0,
    manualMatches: manualMatchCount,
    provisional: window !== null && recentMatches.length < window,
    lastMatchAt: recentMatches.reduce((max, match) => Math.max(max, match.lockedAt), 0),
  };
};
