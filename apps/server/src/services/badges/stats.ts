import type {
  BadgeMetricFilters,
  BadgeRule,
  MiniGameContext,
  MiniGameId,
} from '@banpick/shared';
import { collectAccountHistories } from '../leaderboard/histories';
import { buildPlacementMap, type PlacementSummary } from '../leaderboard/placements';
import { byMatchRecency, manualRecords } from '../leaderboard/stats';
import type { AccountLookup, ManualRankingData, RecentMatchRecord } from '../leaderboard/types';
import type { CosmeticMetricStats } from './cosmeticStats';

export interface BadgeActivityGameRecord {
  game: MiniGameId;
  context: MiniGameContext;
  won: boolean;
  score: number;
  elapsedMs: number;
}

/** Hoạt động của một người trong một trận — đủ chi tiết để cắt cửa sổ và lọc chiều. */
export interface BadgeActivityRecord {
  matchKey: string;
  lockedAt: number;
  bets: number;
  betWins: number;
  betDraws: number;
  minigames: BadgeActivityGameRecord[];
  clanPicks: string[];
  isCaptain: boolean;
  isHost: boolean;
  teamCount: number;
}

export interface BadgeActivityMetrics {
  betCount: number;
  betWins: number;
  betDraws: number;
  minigamePlays: number;
  minigameWins: number;
  clanPickCount: number;
  clanVariety: number;
  /** Thiếu ở fixture cũ; khi có thì mọi metric hoạt động tính từ đây. */
  records?: BadgeActivityRecord[];
}

export interface BadgeStatsEntry {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  score: number;
  manualRanking?: ManualRankingData;
  /** Các trận thật (không gồm bản ghi nhập tay). */
  matches: RecentMatchRecord[];
  placements?: PlacementSummary;
  cosmetics?: CosmeticMetricStats;
  activity?: BadgeActivityMetrics;
}

export interface BadgeMetricContext {
  /** Điểm thấp nhất của từng trận, tính trên toàn bộ người tham gia. */
  matchMinPoints: Map<string, number>;
}

const realMatchesDesc = (entry: BadgeStatsEntry): RecentMatchRecord[] => {
  const unique = new Map<string, RecentMatchRecord>();
  for (const match of entry.matches) {
    if (!match?.manual && !unique.has(match.matchKey)) unique.set(match.matchKey, match);
  }
  return [...unique.values()].sort(byMatchRecency);
};

export const buildBadgeStats = (
  rooms: any[],
  accounts: AccountLookup,
  activity?: Map<string, BadgeActivityMetrics>
): BadgeStatsEntry[] => {
  const histories = collectAccountHistories(rooms, accounts);
  const placements = buildPlacementMap(rooms);
  const entries: BadgeStatsEntry[] = [];

  for (const account of accounts.byId.values()) {
    const history = histories.get(account.id);
    entries.push({
      userId: account.id,
      displayName: account.displayName,
      avatarUrl: account.avatarUrl,
      score: Number(account.score) || 0,
      manualRanking: account.manualRanking,
      placements: placements.get(account.id),
      activity: activity?.get(account.id),
      matches: history?.matches || [],
    });
  }

  return entries;
};

export const buildMetricContext = (entries: BadgeStatsEntry[]): BadgeMetricContext => {
  const matchMinPoints = new Map<string, number>();
  for (const entry of entries) {
    for (const match of realMatchesDesc(entry)) {
      const current = matchMinPoints.get(match.matchKey);
      if (current === undefined || match.points < current) {
        matchMinPoints.set(match.matchKey, match.points);
      }
    }
  }
  return { matchMinPoints };
};

const manualCounts = (manual?: ManualRankingData) => ({
  wins: Math.max(0, Math.trunc(Number(manual?.wins) || 0)),
  losses: Math.max(0, Math.trunc(Number(manual?.losses) || 0)),
  draws: Math.max(0, Math.trunc(Number(manual?.draws) || 0)),
  points: Array.isArray(manual?.points)
    ? manual.points.map((point) => Number(point)).filter((point) => Number.isFinite(point))
    : [],
});

const manualMatchCount = (manual?: ManualRankingData): number => {
  const counts = manualCounts(manual);
  return Math.max(counts.wins + counts.losses + counts.draws, counts.points.length);
};

const matchesForWindow = (
  entry: BadgeStatsEntry,
  rule: BadgeRule,
  includeManual: boolean
): { matches: RecentMatchRecord[]; provisional: boolean; windowSize: number | null } => {
  const ruleWindow = 'window' in rule ? rule.window : undefined;
  const real = realMatchesDesc(entry);
  if (ruleWindow?.kind !== 'LAST_N') {
    return { matches: real, provisional: false, windowSize: null };
  }

  const size = ruleWindow.size;
  const recent = includeManual
    ? [...real, ...manualRecords(entry.manualRanking)].sort(byMatchRecency).slice(0, size)
    : real.slice(0, size);
  return { matches: recent, provisional: recent.length < size, windowSize: size };
};

const sampleSize = (
  entry: BadgeStatsEntry,
  rule: BadgeRule,
  includeManual: boolean
): number => {
  const { matches, windowSize } = matchesForWindow(entry, rule, includeManual);
  if (windowSize !== null) return matches.length;
  const manual = includeManual ? manualMatchCount(entry.manualRanking) : 0;
  return new Set(matches.map((match) => match.matchKey)).size + manual;
};

const countResult = (matches: RecentMatchRecord[], result: 'WIN' | 'LOSS' | 'DRAW'): number =>
  matches.filter((match) => match.result === result).length;

const bestStreak = (
  matches: RecentMatchRecord[],
  result: 'WIN' | 'LOSS' | 'DRAW'
): number => {
  let best = 0;
  let current = 0;
  for (const match of [...matches].sort((a, b) => a.lockedAt - b.lockedAt)) {
    if (match.result === result) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  }
  return best;
};

const top1Count = (
  matches: RecentMatchRecord[],
  context: BadgeMetricContext
): number =>
  matches.filter((match) => {
    const min = context.matchMinPoints.get(match.matchKey);
    return min !== undefined && match.points === min;
  }).length;

const averagePoints = (
  entry: BadgeStatsEntry,
  rule: BadgeRule,
  includeManual: boolean
): number => {
  const ruleWindow = 'window' in rule ? rule.window : undefined;
  if (ruleWindow?.kind === 'LAST_N') {
    const { matches } = matchesForWindow(entry, rule, includeManual);
    if (matches.length === 0) return 0;
    return matches.reduce((sum, match) => sum + match.points, 0) / matches.length;
  }

  const matches = realMatchesDesc(entry);
  const manualPoints = includeManual ? manualCounts(entry.manualRanking).points : [];
  const total = matches.reduce((sum, match) => sum + match.points, 0) + manualPoints.reduce((sum, point) => sum + point, 0);
  const count = matches.length + manualPoints.length;
  return count === 0 ? 0 : total / count;
};

/**
 * Mốc "N trận gần nhất" của chính người này, gộp mọi nguồn (trận, hạng, hoạt động)
 * để placement/activity dùng đúng cùng một cửa sổ với metric suy từ trận.
 */
const recentMatchKeys = (entry: BadgeStatsEntry, size: number): Set<string> => {
  const timeline = new Map<string, number>();
  const push = (matchKey: string | undefined, lockedAt: number) => {
    if (!matchKey) return;
    const current = timeline.get(matchKey);
    if (current === undefined || lockedAt > current) timeline.set(matchKey, lockedAt);
  };
  for (const match of entry.matches) if (!match.manual) push(match.matchKey, match.lockedAt);
  for (const match of entry.placements?.matches || []) push(match.matchKey, match.lockedAt);
  for (const record of entry.activity?.records || []) push(record.matchKey, record.lockedAt);

  return new Set(
    [...timeline.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, size)
      .map(([key]) => key)
  );
};

const MINIGAME_METRICS = new Set<string>([
  'minigamePlays',
  'minigameWins',
  'minigameWinRate',
  'reactionBestMs',
  'mathBestScore',
  'typingBestMs',
  'tugBestScore',
  'stopBarBestError',
]);

interface PlacementTotals {
  total: number;
  top3Count: number;
  podiumRate: number;
  avgPlacement: number;
  bestPlacement: number;
  worstPlacement: number;
}

const placementTotals = (
  entry: BadgeStatsEntry,
  windowKeys: Set<string> | null,
  allowedKeys: Set<string> | null
): PlacementTotals => {
  const rows = (entry.placements?.matches || []).filter(
    (row) =>
      (!windowKeys || windowKeys.has(row.matchKey)) &&
      (!allowedKeys || allowedKeys.has(row.matchKey))
  );
  const placements = rows.map((row) => row.placement);
  const total = placements.length;
  const top3Count = placements.filter((placement) => placement <= 3).length;

  return {
    total,
    top3Count,
    podiumRate: total > 0 ? top3Count / total : 0,
    avgPlacement:
      total > 0
        ? Math.round((placements.reduce((sum, value) => sum + value, 0) / total) * 100) / 100
        : 0,
    bestPlacement: total > 0 ? Math.min(...placements) : 0,
    worstPlacement: total > 0 ? Math.max(...placements) : 0,
  };
};

interface ActivityTotals {
  matchCount: number;
  betCount: number;
  betWins: number;
  betDraws: number;
  minigamePlays: number;
  minigameWins: number;
  minigameWinRate: number;
  reactionBestMs: number;
  mathBestScore: number;
  typingBestMs: number;
  tugBestScore: number;
  stopBarBestError: number;
  clanPickCount: number;
  clanVariety: number;
  clanRepeatMax: number;
  captainCount: number;
  hostCount: number;
}

const winRate = (wins: number, total: number): number => (total > 0 ? wins / total : 0);

/** 0 = chưa có mẫu (thời gian phản xạ/gõ không bao giờ bằng 0 thật). */
const bestAsc = (current: number, next: number): number =>
  next > 0 && (current === 0 || next < current) ? next : current;

/** Fixture cũ chỉ có tổng, không có `records` — khi đó không cắt được cửa sổ, dùng tổng. */
const activityTotals = (
  entry: BadgeStatsEntry,
  windowKeys: Set<string> | null,
  filters?: BadgeMetricFilters
): ActivityTotals => {
  const activity = entry.activity;
  const records = activity?.records;
  if (!records) {
    if (filters) {
      return {
        matchCount: 0, betCount: 0, betWins: 0, betDraws: 0,
        minigamePlays: 0, minigameWins: 0, minigameWinRate: 0,
        reactionBestMs: 0, mathBestScore: 0, typingBestMs: 0, tugBestScore: 0, stopBarBestError: 0,
        clanPickCount: 0, clanVariety: 0, clanRepeatMax: 0, captainCount: 0, hostCount: 0,
      };
    }
    const minigamePlays = activity?.minigamePlays ?? 0;
    const minigameWins = activity?.minigameWins ?? 0;
    return {
      matchCount: 0,
      betCount: activity?.betCount ?? 0,
      betWins: activity?.betWins ?? 0,
      betDraws: activity?.betDraws ?? 0,
      minigamePlays,
      minigameWins,
      minigameWinRate: winRate(minigameWins, minigamePlays),
      reactionBestMs: 0,
      mathBestScore: 0,
      typingBestMs: 0,
      tugBestScore: 0,
      stopBarBestError: 0,
      clanPickCount: activity?.clanPickCount ?? 0,
      clanVariety: activity?.clanVariety ?? 0,
      clanRepeatMax: 0,
      captainCount: 0,
      hostCount: 0,
    };
  }

  const rows = (windowKeys
    ? records.filter((record) => windowKeys.has(record.matchKey))
    : records
  ).filter((row) => {
    if (!filters) return true;
    if (filters.role === 'CAPTAIN' && !row.isCaptain) return false;
    if (filters.role === 'MEMBER' && row.isCaptain) return false;
    if (filters.role === 'HOST' && !row.isHost) return false;
    if (filters.teamCount !== undefined && row.teamCount !== filters.teamCount) return false;
    return true;
  });
  const clanCounts = new Map<string, number>();
  let betCount = 0;
  let betWins = 0;
  let betDraws = 0;
  let minigamePlays = 0;
  let minigameWins = 0;
  let reactionBestMs = 0;
  let mathBestScore = 0;
  let typingBestMs = 0;
  let tugBestScore = 0;
  let stopBarBestError = 0;
  let clanPickCount = 0;
  let captainCount = 0;
  let hostCount = 0;

  for (const row of rows) {
    if (filters?.betOutcome === 'WIN') {
      betCount += row.betWins;
      betWins += row.betWins;
    } else if (filters?.betOutcome === 'DRAW') {
      betCount += row.betDraws;
      betDraws += row.betDraws;
    } else if (filters?.betOutcome === 'LOSS') {
      betCount += Math.max(0, row.bets - row.betWins - row.betDraws);
    } else {
      betCount += row.bets;
      betWins += row.betWins;
      betDraws += row.betDraws;
    }
    if (row.isCaptain) captainCount += 1;
    if (row.isHost) hostCount += 1;

    for (const game of row.minigames) {
      if (filters?.minigame && game.game !== filters.minigame) continue;
      if (filters?.minigameContext && game.context !== filters.minigameContext) continue;
      minigamePlays += 1;
      if (game.won) minigameWins += 1;
      if (game.game === 'REACTION') reactionBestMs = bestAsc(reactionBestMs, game.elapsedMs);
      if (game.game === 'TYPING') typingBestMs = bestAsc(typingBestMs, game.elapsedMs);
      if (game.game === 'MATH') mathBestScore = Math.max(mathBestScore, game.score);
      if (game.game === 'TUG') tugBestScore = Math.max(tugBestScore, game.score);
      if (game.game === 'STOP_BAR') {
        stopBarBestError = bestAsc(stopBarBestError, game.score);
      }
    }

    const picks = filters?.clanId
      ? row.clanPicks.filter((clanId) => clanId === filters.clanId)
      : row.clanPicks;
    clanPickCount += picks.length;
    for (const clanId of picks) {
      clanCounts.set(clanId, (clanCounts.get(clanId) || 0) + 1);
    }
  }

  return {
    matchCount: rows.length,
    betCount,
    betWins,
    betDraws,
    minigamePlays,
    minigameWins,
    minigameWinRate: winRate(minigameWins, minigamePlays),
    reactionBestMs,
    mathBestScore,
    typingBestMs,
    tugBestScore,
    stopBarBestError,
    clanPickCount,
    clanVariety: clanCounts.size,
    clanRepeatMax: clanCounts.size > 0 ? Math.max(...clanCounts.values()) : 0,
    captainCount,
    hostCount,
  };
};

const filterMatchRecords = (
  matches: RecentMatchRecord[],
  filters?: BadgeMetricFilters
): RecentMatchRecord[] => {
  if (!filters) return matches;
  return matches.filter((match) => {
    if (filters.role === 'CAPTAIN' && match.isCaptain !== true) return false;
    if (filters.role === 'MEMBER' && match.isCaptain === true) return false;
    if (filters.role === 'HOST' && match.isHost !== true) return false;
    if (filters.teamCount !== undefined && match.teamCount !== filters.teamCount) return false;
    return true;
  });
};

export const metricValue = (
  entry: BadgeStatsEntry,
  rule: BadgeRule,
  context: BadgeMetricContext
): { value: number; sample: number; provisional: boolean } => {
  const includeManual = 'includeManualMatches' in rule ? rule.includeManualMatches !== false : true;
  const filters = 'filters' in rule ? rule.filters : undefined;
  const { matches: windowMatches, provisional } = matchesForWindow(entry, rule, includeManual);
  // Trận nhập tay không có vai trò/số đội nên bị loại khi bật bộ lọc.
  const matches = filterMatchRecords(windowMatches, filters);
  const manual = includeManual && !filters ? manualCounts(entry.manualRanking) : null;
  const ruleWindow = 'window' in rule ? rule.window : undefined;
  const allTime = ruleWindow?.kind !== 'LAST_N';
  const metric = rule.type === 'STREAK' ? rule.result : rule.type === 'TOP1_COUNT' ? 'top1Count' : rule.metric;
  const placementMetric = [
    'top3Count',
    'podiumRate',
    'avgPlacement',
    'bestPlacement',
    'worstPlacement',
  ].includes(metric);
  const cosmeticMetric = [
    'cosmeticOwnedCount',
    'cosmeticCategoryCount',
    'cosmeticLegendaryPlusCount',
    'cosmeticMythicPlusCount',
    'gachaPulls',
    'equippedCosmeticSlots',
    'tokenBalance',
    'tokenEarned',
    'gachaLegendaryCount',
    'gachaMythicCount',
  ].includes(metric);
  const activityMetric = [
    'betCount',
    'betWins',
    'betWinRate',
    'betDraws',
    'minigamePlays',
    'minigameWins',
    'minigameWinRate',
    'reactionBestMs',
    'mathBestScore',
    'typingBestMs',
    'tugBestScore',
    'stopBarBestError',
    'captainCount',
    'hostCount',
    'clanPickCount',
    'clanVariety',
    'clanRepeatMax',
  ].includes(metric);
  const windowSize = ruleWindow?.kind === 'LAST_N' ? ruleWindow.size : null;
  const windowKeys = windowSize ? recentMatchKeys(entry, windowSize) : null;
  const roleScopedKeys =
    filters && (filters.role !== undefined || filters.teamCount !== undefined)
      ? new Set(matches.map((match) => match.matchKey))
      : null;
  const placement = placementMetric
    ? placementTotals(entry, windowKeys, roleScopedKeys)
    : null;
  const activity = activityMetric ? activityTotals(entry, windowKeys, filters) : null;

  // Mẫu của metric hoạt động là chính mẫu số của nó (số kèo, số phiên, số đợt chọn).
  const activitySample = activity
    ? metric.startsWith('bet')
      ? activity.betCount
      : MINIGAME_METRICS.has(metric)
        ? activity.minigamePlays
        : metric === 'captainCount' || metric === 'hostCount'
          ? activity.matchCount
          : activity.clanPickCount
    : 0;
  const sample = placement
    ? placement.total
    : cosmeticMetric
      ? 1
      : activity
        ? activitySample
        : filters
          ? matches.length
          : sampleSize(entry, rule, includeManual);

  let value: number;
  switch (metric) {
    case 'wins':
      value = countResult(matches, 'WIN') + (allTime ? manual?.wins || 0 : 0);
      break;
    case 'losses':
      value = countResult(matches, 'LOSS') + (allTime ? manual?.losses || 0 : 0);
      break;
    case 'draws':
      value = countResult(matches, 'DRAW') + (allTime ? manual?.draws || 0 : 0);
      break;
    case 'matches':
      value = sample;
      break;
    case 'avgPoints':
      value = averagePoints(entry, rule, includeManual);
      break;
    case 'winRate': {
      const wins = countResult(matches, 'WIN') + (allTime ? manual?.wins || 0 : 0);
      const losses = countResult(matches, 'LOSS') + (allTime ? manual?.losses || 0 : 0);
      const draws = countResult(matches, 'DRAW') + (allTime ? manual?.draws || 0 : 0);
      const decided = wins + losses + draws;
      value = decided > 0 ? wins / decided : 0;
      break;
    }
    case 'top1Rate':
      value = matches.length > 0 ? top1Count(matches, context) / matches.length : 0;
      break;
    case 'totalPoints':
      value =
        matches.reduce((sum, match) => sum + match.points, 0) +
        (allTime ? (manual?.points || []).reduce((sum, point) => sum + point, 0) : 0);
      break;
    case 'bestPoints': {
      const points = [
        ...matches.map((match) => match.points),
        ...(allTime ? manual?.points || [] : []),
      ];
      value = points.length > 0 ? Math.min(...points) : 0;
      break;
    }
    case 'worstPoints': {
      const points = [
        ...matches.map((match) => match.points),
        ...(allTime ? manual?.points || [] : []),
      ];
      value = points.length > 0 ? Math.max(...points) : 0;
      break;
    }
    case 'pointsSpread': {
      const points = [
        ...matches.map((match) => match.points),
        ...(allTime ? manual?.points || [] : []),
      ];
      value = points.length > 0 ? Math.max(...points) - Math.min(...points) : 0;
      break;
    }
    case 'currentWinStreak': {
      let run = 0;
      for (const match of matches) {
        if (match.result !== 'WIN') break;
        run += 1;
      }
      value = run;
      break;
    }
    case 'bestLossStreak':
      value = bestStreak(matches, 'LOSS');
      break;
    case 'bestDrawStreak':
      value = bestStreak(matches, 'DRAW');
      break;
    case 'roundsPlayed':
      value = matches.reduce((sum, match) => sum + (Number(match.rounds) || 0), 0);
      break;
    case 'top1Count':
      value = top1Count(matches, context);
      break;
    case 'bestWinStreak':
      value = bestStreak(matches, 'WIN');
      break;
    case 'WIN':
      value = bestStreak(matches, 'WIN');
      break;
    case 'LOSS':
      value = bestStreak(matches, 'LOSS');
      break;
    case 'DRAW':
      value = bestStreak(matches, 'DRAW');
      break;
    case 'mmr':
      value = entry.score;
      break;
    case 'top3Count':
      value = placement!.top3Count;
      break;
    case 'podiumRate':
      value = placement!.podiumRate;
      break;
    case 'avgPlacement':
      value = placement!.avgPlacement;
      break;
    case 'bestPlacement':
      value = placement!.bestPlacement;
      break;
    case 'worstPlacement':
      value = placement!.worstPlacement;
      break;
    case 'cosmeticOwnedCount':
      value = entry.cosmetics?.ownedCount ?? 0;
      break;
    case 'cosmeticCategoryCount':
      value = entry.cosmetics?.categoryCount ?? 0;
      break;
    case 'cosmeticLegendaryPlusCount':
      value = entry.cosmetics?.legendaryPlusCount ?? 0;
      break;
    case 'cosmeticMythicPlusCount':
      value = entry.cosmetics?.mythicPlusCount ?? 0;
      break;
    case 'gachaPulls':
      value = entry.cosmetics?.gachaPulls ?? 0;
      break;
    case 'equippedCosmeticSlots':
      value = entry.cosmetics?.equippedSlots ?? 0;
      break;
    case 'betCount':
      value = activity!.betCount;
      break;
    case 'betWins':
      value = activity!.betWins;
      break;
    case 'betWinRate':
      value = activity!.betCount ? activity!.betWins / activity!.betCount : 0;
      break;
    case 'minigamePlays':
      value = activity!.minigamePlays;
      break;
    case 'minigameWins':
      value = activity!.minigameWins;
      break;
    case 'clanPickCount':
      value = activity!.clanPickCount;
      break;
    case 'clanVariety':
      value = activity!.clanVariety;
      break;
    case 'betDraws':
      value = activity!.betDraws;
      break;
    case 'minigameWinRate':
      value = activity!.minigameWinRate;
      break;
    case 'reactionBestMs':
      value = activity!.reactionBestMs;
      break;
    case 'mathBestScore':
      value = activity!.mathBestScore;
      break;
    case 'typingBestMs':
      value = activity!.typingBestMs;
      break;
    case 'tugBestScore':
      value = activity!.tugBestScore;
      break;
    case 'stopBarBestError':
      value = activity!.stopBarBestError;
      break;
    case 'captainCount':
      value = activity!.captainCount;
      break;
    case 'hostCount':
      value = activity!.hostCount;
      break;
    case 'clanRepeatMax':
      value = activity!.clanRepeatMax;
      break;
    case 'tokenBalance':
      value = entry.cosmetics?.tokenBalance ?? 0;
      break;
    case 'tokenEarned':
      value = entry.cosmetics?.tokenEarned ?? 0;
      break;
    case 'gachaLegendaryCount':
      value = entry.cosmetics?.gachaLegendaryCount ?? 0;
      break;
    case 'gachaMythicCount':
      value = entry.cosmetics?.gachaMythicCount ?? 0;
      break;
    default:
      value = 0;
  }

  return { value: Math.round(value * 100) / 100, sample, provisional };
};
