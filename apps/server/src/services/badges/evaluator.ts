import type { BadgeRule, BadgeTieBreak, BadgeTiePolicy } from '@banpick/shared';
import { isBadgeMinigameBestMetric } from '@banpick/shared';
import {
  buildMetricContext,
  metricValue,
  type BadgeStatsEntry,
} from './stats';

export interface BadgeCandidate {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  metricValue: number;
}

export interface EvaluateOptions {
  limit: number | null;
  tiePolicy: BadgeTiePolicy;
  tieBreak: BadgeTieBreak;
}

const isCountMetric = (metric: string): boolean =>
  [
    'wins',
    'losses',
    'draws',
    'matches',
    'top1Count',
    'bestWinStreak',
    'top3Count',
    'cosmeticOwnedCount',
    'cosmeticCategoryCount',
    'cosmeticLegendaryPlusCount',
    'cosmeticMythicPlusCount',
    'gachaPulls',
    'equippedCosmeticSlots',
    'betCount',
    'betWins',
    'minigamePlays',
    'minigameWins',
    'clanPickCount',
    'clanVariety',
    'betDraws',
    'roundsPlayed',
    'currentWinStreak',
    'bestLossStreak',
    'bestDrawStreak',
    'captainCount',
    'hostCount',
    'clanRepeatMax',
    'tokenBalance',
    'tokenEarned',
    'gachaLegendaryCount',
    'gachaMythicCount',
    'totalPoints',
    'reactionBestMs',
    'mathBestScore',
    'typingBestMs',
    'tugBestScore',
    'stopBarBestError',
  ].includes(metric);

const tieCompare = (a: BadgeCandidate, b: BadgeCandidate, tieBreak: BadgeTieBreak): number => {
  if (tieBreak === 'USER_ID') return a.userId.localeCompare(b.userId);
  return (
    a.displayName.localeCompare(b.displayName, 'vi') || a.userId.localeCompare(b.userId)
  );
};

const sortCandidates = (
  candidates: BadgeCandidate[],
  direction: 1 | -1,
  tieBreak: BadgeTieBreak
): BadgeCandidate[] =>
  [...candidates].sort(
    (a, b) => direction * (a.metricValue - b.metricValue) || tieCompare(a, b, tieBreak)
  );

/** Cắt theo giới hạn; ALL_TIED giữ toàn bộ người đồng hạng tại ngưỡng cắt. */
const applyLimit = (
  sorted: BadgeCandidate[],
  limit: number | null,
  tiePolicy: BadgeTiePolicy
): BadgeCandidate[] => {
  if (!limit || limit <= 0 || sorted.length <= limit) return sorted;

  const cut = sorted.slice(0, limit);
  if (tiePolicy === 'CUT_AT_N') return cut;

  const cutoff = cut[cut.length - 1].metricValue;
  let end = limit;
  while (end < sorted.length && sorted[end].metricValue === cutoff) end += 1;
  return sorted.slice(0, end);
};

const passesThreshold = (
  value: number,
  comparator: 'GTE' | 'LTE' | 'EQ',
  target: number
): boolean => {
  if (comparator === 'GTE') return value >= target;
  if (comparator === 'LTE') return value <= target;
  return value === target;
};

export const evaluateRule = (
  rule: BadgeRule,
  entries: BadgeStatsEntry[],
  options: EvaluateOptions
): BadgeCandidate[] => {
  const context = buildMetricContext(entries);
  const minSample =
    rule.type === 'TOP_METRIC' || rule.type === 'THRESHOLD'
      ? rule.minSample ??
        (rule.metric === 'avgPoints' || isBadgeMinigameBestMetric(rule.metric) ? 1 : 0)
      : 0;
  const excludeProvisional =
    (rule.type === 'TOP_METRIC' || rule.type === 'THRESHOLD') &&
    rule.excludeProvisional === true;

  const prepared: BadgeCandidate[] = [];
  for (const entry of entries) {
    const computed = metricValue(entry, rule, context);
    if (computed.sample < minSample) continue;
    if (excludeProvisional && computed.provisional) continue;
    prepared.push({
      userId: entry.userId,
      displayName: entry.displayName,
      avatarUrl: entry.avatarUrl,
      metricValue: computed.value,
    });
  }

  if (rule.type === 'TOP_METRIC') {
    const eligible = isCountMetric(rule.metric)
      ? prepared.filter((candidate) => candidate.metricValue > 0)
      : prepared;
    const direction = rule.order === 'ASC' ? 1 : -1;
    const sorted = sortCandidates(eligible, direction, options.tieBreak);
    return applyLimit(sorted, options.limit ?? 1, options.tiePolicy);
  }

  if (rule.type === 'THRESHOLD') {
    const eligible = prepared.filter((candidate) =>
      passesThreshold(candidate.metricValue, rule.comparator, rule.value)
    );
    const direction = rule.comparator === 'LTE' ? 1 : -1;
    const sorted = sortCandidates(eligible, direction, options.tieBreak);
    return applyLimit(sorted, options.limit, options.tiePolicy);
  }

  if (rule.type === 'STREAK') {
    const eligible = prepared.filter((candidate) => candidate.metricValue >= rule.count);
    const sorted = sortCandidates(eligible, -1, options.tieBreak);
    return applyLimit(sorted, options.limit, options.tiePolicy);
  }

  const eligible = prepared.filter((candidate) => candidate.metricValue >= rule.count);
  const sorted = sortCandidates(eligible, -1, options.tieBreak);
  return applyLimit(sorted, options.limit, options.tiePolicy);
};
