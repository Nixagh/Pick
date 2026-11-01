import type { BadgeRule } from '@banpick/shared';
import { collectAccountHistories } from '../leaderboard/histories';
import { buildPlacementMap, type PlacementSummary } from '../leaderboard/placements';
import { byMatchRecency, manualRecords } from '../leaderboard/stats';
import type { AccountLookup, ManualRankingData, RecentMatchRecord } from '../leaderboard/types';
import type { CosmeticMetricStats } from './cosmeticStats';

export interface BadgeActivityMetrics {
  betCount: number;
  betWins: number;
  betDraws: number;
  minigamePlays: number;
  minigameWins: number;
  clanPickCount: number;
  clanVariety: number;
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

export const metricValue = (
  entry: BadgeStatsEntry,
  rule: BadgeRule,
  context: BadgeMetricContext
): { value: number; sample: number; provisional: boolean } => {
  const includeManual = 'includeManualMatches' in rule ? rule.includeManualMatches !== false : true;
  const { matches, provisional } = matchesForWindow(entry, rule, includeManual);
  const manual = includeManual ? manualCounts(entry.manualRanking) : null;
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
  ].includes(metric);
  const activityMetric = [
    'betCount',
    'betWins',
    'betWinRate',
    'minigamePlays',
    'minigameWins',
    'clanPickCount',
    'clanVariety',
  ].includes(metric);
  // Mẫu của metric hoạt động là chính mẫu số của nó (số kèo, số phiên, số đợt chọn).
  const activitySample = !activityMetric
    ? 0
    : metric.startsWith('bet')
      ? entry.activity?.betCount ?? 0
      : metric.startsWith('minigame')
        ? entry.activity?.minigamePlays ?? 0
        : entry.activity?.clanPickCount ?? 0;
  const sample = placementMetric
    ? entry.placements?.total ?? 0
    : cosmeticMetric
      ? 1
      : activityMetric
        ? activitySample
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
      value = entry.placements?.top3Count ?? 0;
      break;
    case 'podiumRate':
      value = entry.placements?.total
        ? entry.placements.top3Count / entry.placements.total
        : 0;
      break;
    case 'avgPlacement':
      value = entry.placements?.avgPlacement ?? 0;
      break;
    case 'bestPlacement':
      value = entry.placements?.bestPlacement ?? 0;
      break;
    case 'worstPlacement':
      value = entry.placements?.worstPlacement ?? 0;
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
      value = entry.activity?.betCount ?? 0;
      break;
    case 'betWins':
      value = entry.activity?.betWins ?? 0;
      break;
    case 'betWinRate':
      value = entry.activity?.betCount
        ? entry.activity.betWins / entry.activity.betCount
        : 0;
      break;
    case 'minigamePlays':
      value = entry.activity?.minigamePlays ?? 0;
      break;
    case 'minigameWins':
      value = entry.activity?.minigameWins ?? 0;
      break;
    case 'clanPickCount':
      value = entry.activity?.clanPickCount ?? 0;
      break;
    case 'clanVariety':
      value = entry.activity?.clanVariety ?? 0;
      break;
    default:
      value = 0;
  }

  return { value: Math.round(value * 100) / 100, sample, provisional };
};
