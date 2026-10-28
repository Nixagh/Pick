import {
  ACHIEVEMENT_BADGES,
  AchievementBadgeId,
  AchievementBadgeSummary,
} from '@banpick/shared';
import { LeaderboardEntry } from './types';

type BadgeCandidate = Omit<LeaderboardEntry, 'rank'>;

interface BadgeFinding {
  summary: AchievementBadgeSummary;
  userIds: string[];
}

const makeSummary = (
  id: AchievementBadgeId,
  value: number,
  holders: BadgeCandidate[],
  extraDescription = ''
): BadgeFinding => {
  const meta = ACHIEVEMENT_BADGES[id];
  return {
    summary: {
      id,
      title: meta.title,
      description: `${meta.description}${extraDescription}`,
      value,
      basis: meta.basis,
      holders: holders
        .map((entry) => ({ userId: entry.userId, displayName: entry.displayName }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi')),
      manualAffected: holders.some((entry) => entry.manualMatches > 0),
    },
    userIds: holders.map((entry) => entry.userId),
  };
};

const findMaxBadge = (
  entries: BadgeCandidate[],
  id: AchievementBadgeId,
  read: (entry: BadgeCandidate) => number,
  isEligible: (entry: BadgeCandidate) => boolean = () => true
): BadgeFinding | null => {
  const eligible = entries.filter(isEligible);
  if (eligible.length === 0) return null;
  const value = Math.max(...eligible.map(read));
  if (value <= 0) return null;
  return makeSummary(id, value, eligible.filter((entry) => read(entry) === value));
};

export const computeAchievementBadges = (
  entries: BadgeCandidate[],
  windowSize: number
): { banners: AchievementBadgeSummary[]; badgesByUser: Map<string, AchievementBadgeId[]> } => {
  const findings: Array<BadgeFinding | null> = [
    findMaxBadge(entries, 'MOST_WINS', (entry) => entry.wins),
    findMaxBadge(entries, 'MOST_LOSSES', (entry) => entry.losses),
    findMaxBadge(entries, 'MOST_DRAWS', (entry) => entry.draws),
  ];

  const eligibleAvg = entries.filter((entry) => !entry.provisional && entry.windowMatches > 0);
  if (eligibleAvg.length > 0) {
    const value = Math.min(...eligibleAvg.map((entry) => entry.avgPoints));
    findings.push(
      makeSummary(
        'LOWEST_AVG',
        value,
        eligibleAvg.filter((entry) => entry.avgPoints === value),
        ` · cửa sổ ${windowSize} trận`
      )
    );
  } else {
    findings.push(null);
  }

  findings.push(findMaxBadge(entries, 'MOST_MATCHES', (entry) => entry.totalMatches));

  const banners: AchievementBadgeSummary[] = [];
  const badgesByUser = new Map<string, AchievementBadgeId[]>();
  for (const found of findings) {
    if (!found) continue;
    banners.push(found.summary);
    for (const userId of found.userIds) {
      const current = badgesByUser.get(userId) || [];
      current.push(found.summary.id);
      badgesByUser.set(userId, current);
    }
  }
  return { banners, badgesByUser };
};
