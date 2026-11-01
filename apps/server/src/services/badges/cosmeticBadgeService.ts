import { BADGE_SEASON_ALL, type BadgeRule } from '@banpick/shared';
import { BadgeRepository } from '../../repositories/BadgeRepository';
import { UserRepository } from '../../repositories/UserRepository';
import { emitDataChanged } from '../dataEvents';
import { evaluateRule } from './evaluator';
import { buildCosmeticMetricStats } from './cosmeticStats';
import type { BadgeStatsEntry } from './stats';

const repository = new BadgeRepository();
const userRepository = new UserRepository();

export const COSMETIC_BADGE_METRICS = new Set<string>([
  'cosmeticOwnedCount',
  'cosmeticCategoryCount',
  'cosmeticLegendaryPlusCount',
  'cosmeticMythicPlusCount',
  'gachaPulls',
  'equippedCosmeticSlots',
]);

const isCosmeticRule = (rule: BadgeRule | null | undefined): boolean =>
  !!rule && 'metric' in rule && COSMETIC_BADGE_METRICS.has(rule.metric);

/**
 * Đánh giá riêng các badge ngoại trang của một user sau gacha/grant/equip.
 * Chỉ ADD_ONLY, không thu hồi badge đã đạt; lỗi không làm hỏng thao tác chính.
 */
export const recalculateCosmeticBadgesForUser = async (
  userId: string
): Promise<{ added: number; evaluated: number }> => {
  try {
    const [users, definitions] = await Promise.all([
      userRepository.findByIds([userId]),
      repository.listActiveDefinitions(),
    ]);
    const user = users.find((entry: any) => String(entry.id) === String(userId));
    if (!user) return { added: 0, evaluated: 0 };

    const cosmetics = (await buildCosmeticMetricStats([userId])).get(userId);
    const entry: BadgeStatsEntry = {
      userId,
      displayName: user.displayName || 'Người chơi',
      avatarUrl: user.avatarUrl,
      score: Number(user.score) || 0,
      matches: [],
      cosmetics,
    };

    let added = 0;
    let evaluated = 0;
    for (const definition of definitions) {
      if (
        !definition.rule ||
        definition.awardMode === 'MANUAL' ||
        !isCosmeticRule(definition.rule)
      ) {
        continue;
      }
      evaluated += 1;
      const candidates = evaluateRule(definition.rule, [entry], {
        limit: definition.grantLimit ?? null,
        tiePolicy: definition.tiePolicy,
        tieBreak: definition.tieBreak,
      });
      for (const candidate of candidates) {
        const inserted =
          definition.tracking === 'LIVE'
            ? await repository.activateAutoAward(
                definition.code,
                candidate.userId,
                definition.seasonId || BADGE_SEASON_ALL,
                candidate.metricValue
              )
            : await repository.insertAutoAwardIfMissing(
                definition.code,
                candidate.userId,
                definition.seasonId || BADGE_SEASON_ALL,
                candidate.metricValue
              );
        if (inserted) added += 1;
      }
    }

    if (added > 0) emitDataChanged(['account', 'leaderboard']);
    return { added, evaluated };
  } catch (error: any) {
    console.error('Không tính lại được huy hiệu ngoại trang:', error?.message || error);
    return { added: 0, evaluated: 0 };
  }
};
