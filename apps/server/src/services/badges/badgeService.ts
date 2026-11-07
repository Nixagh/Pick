import {
  BADGE_RARITY_WEIGHT,
  BADGE_SEASON_ALL,
  type BadgeAwardMode,
  type BadgeAwardView,
  type BadgeDefinitionView,
  type BadgeRule,
  type BadgeTieBreak,
  type BadgeTiePolicy,
  type BadgeTracking,
  type BadgeView,
} from '@banpick/shared';
import { BadgeRepository } from '../../repositories/BadgeRepository';
import { UserRepository } from '../../repositories/UserRepository';
import { mongoStore } from '../../store/mongoStore';
import { HttpError } from '../../utils/httpError';
import { buildAccountLookup } from '../leaderboard/accounts';
import type { CreateBadgeDto, UpdateBadgeDto } from '../../dtos/badge';
import { evaluateRule, type BadgeCandidate } from './evaluator';
import { buildBadgeStats, type BadgeStatsEntry } from './stats';
import { buildCosmeticMetricStats } from './cosmeticStats';
import { loadBadgeActivity } from './activityStats';
import { deleteBadgeIcon, saveBadgeIcon } from './iconStorage';
import { emitDataChanged } from '../dataEvents';
import type { IBadgeDefinition } from '../../models/BadgeDefinition.model';
import type { IBadgeAward } from '../../models/BadgeAward.model';

const repository = new BadgeRepository();
const userRepository = new UserRepository();

const toDefinitionView = (
  definition: IBadgeDefinition,
  holdersCount = 0
): BadgeDefinitionView => ({
  id: String(definition._id),
  code: definition.code,
  name: definition.name,
  description: definition.description || '',
  iconType: definition.iconType,
  iconValue: definition.iconValue,
  color: definition.color,
  rarity: definition.rarity,
  awardMode: definition.awardMode,
  tracking: definition.tracking || 'PERMANENT',
  rule: (definition.rule as BadgeDefinitionView['rule']) || null,
  grantLimit: definition.grantLimit ?? null,
  tiePolicy: definition.tiePolicy,
  tieBreak: definition.tieBreak,
  active: definition.active,
  sortOrder: definition.sortOrder,
  seasonId: definition.seasonId || BADGE_SEASON_ALL,
  holdersCount,
  createdAt: definition.createdAt?.getTime(),
  updatedAt: definition.updatedAt?.getTime(),
});

/** Mốc hiển thị bằng chữ trong chip; TOP_METRIC (đương kim) không có mốc. */
export const milestoneOf = (definition: IBadgeDefinition): number | undefined => {
  const rule = definition.rule;
  if (!rule) return undefined;
  if (rule.type === 'THRESHOLD') return rule.value;
  if (rule.type === 'STREAK' || rule.type === 'TOP1_COUNT') return rule.count;
  return undefined;
};

const toBadgeView = (definition: IBadgeDefinition, award: IBadgeAward): BadgeView => {
  const milestone = milestoneOf(definition);
  return {
    code: definition.code,
    name: definition.name,
    description: definition.description || '',
    iconType: definition.iconType,
    iconValue: definition.iconValue,
    color: definition.color,
    rarity: definition.rarity,
    tracking: definition.tracking || 'PERMANENT',
    awardedAt: award.awardedAt?.getTime(),
    ...(typeof award.metricValue === 'number' ? { metricValue: award.metricValue } : {}),
    ...(milestone !== undefined ? { milestone } : {}),
  };
};

const sortBadgeViews = (
  views: BadgeView[],
  definitionByCode: Map<string, IBadgeDefinition>
): BadgeView[] =>
  [...views].sort((a, b) => {
    const left = definitionByCode.get(a.code);
    const right = definitionByCode.get(b.code);
    return (
      (left?.sortOrder ?? 0) - (right?.sortOrder ?? 0) ||
      BADGE_RARITY_WEIGHT[b.rarity] - BADGE_RARITY_WEIGHT[a.rarity] ||
      (b.awardedAt ?? 0) - (a.awardedAt ?? 0) ||
      a.name.localeCompare(b.name, 'vi')
    );
  });

const ACTIVITY_METRICS = new Set([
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
  'clanPickCount',
  'clanVariety',
  'clanRepeatMax',
  'captainCount',
  'hostCount',
]);

/** Nguồn hoạt động chỉ cần đọc khi có definition thật sự dùng metric của nó. */
const usesActivityMetric = (definitions: IBadgeDefinition[]): boolean =>
  definitions.some(
    (definition) =>
      !!definition.rule && ACTIVITY_METRICS.has(String((definition.rule as any).metric || ''))
  );

const loadStats = async (definitions: IBadgeDefinition[] = []): Promise<BadgeStatsEntry[]> => {
  const [rooms, users, activity] = await Promise.all([
    mongoStore.getAllFinishedRankings(),
    userRepository.findAccounts(),
    usesActivityMetric(definitions) ? loadBadgeActivity() : Promise.resolve(undefined),
  ]);
  const entries = buildBadgeStats(rooms, buildAccountLookup(users), activity);
  const cosmeticStats = await buildCosmeticMetricStats(entries.map((entry) => entry.userId));
  return entries.map((entry) => ({
    ...entry,
    cosmetics: cosmeticStats.get(entry.userId),
  }));
};

const requireDefinition = async (id: string): Promise<IBadgeDefinition> => {
  const definition = await repository.findDefinitionById(id);
  if (!definition) throw new HttpError('Không tìm thấy huy hiệu', 404);
  return definition;
};

const existingAwardUserIds = async (
  definition: IBadgeDefinition
): Promise<Set<string>> => {
  const awards = await repository.listActiveAwardsForBadge(
    definition.code,
    definition.seasonId
  );
  return new Set(awards.map((award) => award.userId));
};

const evaluateDefinition = (
  definition: IBadgeDefinition,
  stats: BadgeStatsEntry[]
): BadgeCandidate[] => {
  if (!definition.rule) return [];
  return evaluateRule(definition.rule, stats, {
    limit: definition.grantLimit ?? null,
    tiePolicy: definition.tiePolicy,
    tieBreak: definition.tieBreak,
  });
};

const previewCandidates = async (
  definition: IBadgeDefinition
): Promise<BadgeCandidate[]> =>
  evaluateDefinition(definition, await loadStats([definition]));

const applyCandidates = async (
  definition: IBadgeDefinition,
  candidates: BadgeCandidate[],
  mode: 'ADD_ONLY' | 'SYNC',
  actor: string
): Promise<{ added: number; revoked: number; candidates: number }> => {
  let added = 0;
  for (const candidate of candidates) {
    const inserted =
      definition.tracking === 'LIVE'
        ? await repository.activateAutoAward(
            definition.code,
            candidate.userId,
            definition.seasonId,
            candidate.metricValue
          )
        : await repository.insertAutoAwardIfMissing(
            definition.code,
            candidate.userId,
            definition.seasonId,
            candidate.metricValue
          );
    if (inserted) added += 1;
  }

  let revoked = 0;
  const effectiveMode = definition.tracking === 'LIVE' ? 'SYNC' : mode;
  if (effectiveMode === 'SYNC') {
    const keepUserIds = candidates.map((candidate) => candidate.userId);
    revoked =
      definition.tracking === 'LIVE'
        ? await repository.revokeAllAwardsNotIn(
            definition.code,
            definition.seasonId,
            keepUserIds,
            actor,
            'Không còn là người giữ đương kim'
          )
        : await repository.revokeAutoAwardsNotIn(
            definition.code,
            definition.seasonId,
            keepUserIds,
            actor,
            'Không còn đạt điều kiện khi tính lại'
          );
  }

  return { added, revoked, candidates: candidates.length };
};

const syncLiveDefinition = async (
  definition: IBadgeDefinition,
  actor: string
): Promise<{ added: number; revoked: number; candidates: number } | null> => {
  if (definition.tracking !== 'LIVE' || !definition.rule) return null;
  const stats = await loadStats([definition]);
  return applyCandidates(
    definition,
    evaluateDefinition(definition, stats),
    'SYNC',
    actor
  );
};

export const badgeService = {
  async listDefinitions(
    page = 1,
    limit = 10
  ): Promise<{
    badges: BadgeDefinitionView[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const [result, counts] = await Promise.all([
      repository.listDefinitionsPaginated(page, limit),
      repository.countActiveAwardsByBadge(),
    ]);
    return {
      badges: result.definitions.map((definition) =>
        toDefinitionView(definition, counts.get(definition.code) || 0)
      ),
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
    };
  },

  async listPublicDefinitions(): Promise<BadgeDefinitionView[]> {
    const [definitions, counts] = await Promise.all([
      repository.listActiveDefinitions(),
      repository.countActiveAwardsByBadge(),
    ]);
    return definitions.map((definition) =>
      toDefinitionView(definition, counts.get(definition.code) || 0)
    );
  },

  async getDefinition(id: string): Promise<BadgeDefinitionView> {
    const definition = await requireDefinition(id);
    const holdersCount = await repository.countActiveAwards(
      definition.code,
      definition.seasonId
    );
    return toDefinitionView(definition, holdersCount);
  },

  async createDefinition(input: CreateBadgeDto, actor = 'ADMIN'): Promise<BadgeDefinitionView> {
    const existing = await repository.findDefinitionByCode(input.code);
    if (existing) throw new HttpError('Mã huy hiệu đã tồn tại', 409);

    const definition = await repository.createDefinition({
      ...input,
      rule: input.rule || null,
      seasonId: BADGE_SEASON_ALL,
      createdBy: actor,
    });
    if (definition.tracking === 'LIVE') {
      await syncLiveDefinition(definition, actor);
    }
    const holdersCount = await repository.countActiveAwards(
      definition.code,
      definition.seasonId
    );
    emitDataChanged(['leaderboard', 'account']);
    return toDefinitionView(definition, holdersCount);
  },

  async updateDefinition(id: string, input: UpdateBadgeDto): Promise<BadgeDefinitionView> {
    const definition = await requireDefinition(id);
    const previousIcon = definition.iconValue;
    const previousIconType = definition.iconType;

    const updated = await repository.updateDefinition(id, {
      ...input,
      rule: input.rule || null,
    });
    if (!updated) throw new HttpError('Không cập nhật được huy hiệu', 500);

    if (
      previousIconType === 'IMAGE' &&
      (input.iconType !== 'IMAGE' || previousIcon !== input.iconValue)
    ) {
      await deleteBadgeIcon(previousIcon);
    }

    if (updated.tracking === 'LIVE') {
      await syncLiveDefinition(updated, 'ADMIN');
    }

    const holdersCount = await repository.countActiveAwards(
      updated.code,
      updated.seasonId
    );
    emitDataChanged(['leaderboard', 'account']);
    return toDefinitionView(updated, holdersCount);
  },

  async deleteDefinition(id: string): Promise<void> {
    const definition = await requireDefinition(id);
    if (await repository.hasAnyAward(definition.code)) {
      throw new HttpError(
        'Huy hiệu đã có người nhận, hãy tắt thay vì xóa để giữ lịch sử',
        409
      );
    }
    await repository.deleteDefinition(id);
    if (definition.iconType === 'IMAGE') {
      await deleteBadgeIcon(definition.iconValue);
    }
    emitDataChanged(['leaderboard', 'account']);
  },

  async preview(id: string): Promise<{
    candidates: Array<BadgeCandidate & { alreadyAwarded: boolean }>;
    existingCount: number;
    grantLimit: number | null;
    tiePolicy: string;
  }> {
    const definition = await requireDefinition(id);
    const [candidates, awardedIds] = await Promise.all([
      previewCandidates(definition),
      existingAwardUserIds(definition),
    ]);
    return {
      candidates: candidates.map((candidate) => ({
        ...candidate,
        alreadyAwarded: awardedIds.has(candidate.userId),
      })),
      existingCount: awardedIds.size,
      grantLimit: definition.grantLimit ?? null,
      tiePolicy: definition.tiePolicy,
    };
  },

  /**
   * Dry-run rule đang nhập trong form (chưa lưu): dựng definition tạm trong RAM rồi
   * chạy đúng evaluator, không ghi DB.
   */
  async previewRule(input: {
    rule: BadgeRule | null;
    awardMode: BadgeAwardMode;
    tracking: BadgeTracking;
    grantLimit: number | null;
    tiePolicy: BadgeTiePolicy;
    tieBreak: BadgeTieBreak;
  }): Promise<{ candidates: BadgeCandidate[]; total: number; evaluatedAt: number }> {
    if (input.awardMode === 'MANUAL' || !input.rule) {
      return { candidates: [], total: 0, evaluatedAt: Date.now() };
    }

    const definition = {
      code: '__PREVIEW__',
      name: 'Xem trước',
      description: '',
      iconType: 'GLYPH',
      iconValue: 'trophy',
      color: '#f59e0b',
      rarity: 'COMMON',
      awardMode: input.awardMode,
      tracking: input.tracking,
      rule: input.rule,
      grantLimit: input.grantLimit,
      tiePolicy: input.tiePolicy,
      tieBreak: input.tieBreak,
      active: true,
      sortOrder: 0,
      seasonId: BADGE_SEASON_ALL,
    } as unknown as IBadgeDefinition;

    const candidates = await previewCandidates(definition);
    return { candidates, total: candidates.length, evaluatedAt: Date.now() };
  },

  async recalculate(
    id: string,
    mode: 'ADD_ONLY' | 'SYNC',
    actor = 'ADMIN'
  ): Promise<{ added: number; revoked: number; candidates: number }> {
    const definition = await requireDefinition(id);
    if (!definition.rule) {
      throw new HttpError('Huy hiệu này không có điều kiện tự động', 400);
    }

    const candidates = await previewCandidates(definition);
    const result = await applyCandidates(definition, candidates, mode, actor);
    emitDataChanged(['leaderboard', 'account']);
    return result;
  },

  /** Đánh giá mọi huy hiệu tự động; lỗi từng huy hiệu không làm hỏng thao tác gọi. */
  async recalculateAll(
    mode: 'ADD_ONLY' | 'SYNC' = 'ADD_ONLY',
    actor = 'SYSTEM'
  ): Promise<{ added: number; revoked: number; definitions: number }> {
    const definitions = (await repository.listActiveDefinitions()).filter(
      (definition) => definition.rule && definition.awardMode !== 'MANUAL'
    );
    if (definitions.length === 0) return { added: 0, revoked: 0, definitions: 0 };

    const stats = await loadStats(definitions);
    let added = 0;
    let revoked = 0;
    let processed = 0;

    for (const definition of definitions) {
      try {
        const result = await applyCandidates(
          definition,
          evaluateDefinition(definition, stats),
          mode,
          actor
        );
        added += result.added;
        revoked += result.revoked;
        processed += 1;
      } catch (error: any) {
        console.error(`Không tính lại được huy hiệu ${definition.code}:`, error?.message || error);
      }
    }

    return { added, revoked, definitions: processed };
  },

  /** Đánh giá riêng các huy hiệu đương kim, dùng cho migration/backfill. */
  async recalculateLiveBadges(
    actor = 'SYSTEM'
  ): Promise<{ added: number; revoked: number; definitions: number }> {
    const definitions = (await repository.listActiveDefinitions()).filter(
      (definition) => definition.rule && definition.tracking === 'LIVE'
    );
    if (definitions.length === 0) return { added: 0, revoked: 0, definitions: 0 };

    const stats = await loadStats(definitions);
    let added = 0;
    let revoked = 0;
    let processed = 0;

    for (const definition of definitions) {
      try {
        const result = await applyCandidates(
          definition,
          evaluateDefinition(definition, stats),
          'SYNC',
          actor
        );
        added += result.added;
        revoked += result.revoked;
        processed += 1;
      } catch (error: any) {
        console.error(
          `Không tính lại được huy hiệu đương kim ${definition.code}:`,
          error?.message || error
        );
      }
    }

    emitDataChanged(['leaderboard', 'account']);
    return { added, revoked, definitions: processed };
  },

  async grant(
    id: string,
    input: { userId: string; note?: string },
    actor = 'ADMIN'
  ): Promise<BadgeAwardView> {
    const definition = await requireDefinition(id);
    if (definition.tracking === 'LIVE') {
      throw new HttpError('Huy hiệu đương kim không hỗ trợ trao tay', 400);
    }
    const user = await userRepository.findAuthById(input.userId);
    if (!user) throw new HttpError('Không tìm thấy người chơi', 404);

    const activeCount = await repository.countActiveAwards(
      definition.code,
      definition.seasonId
    );
    const existing = await repository.findAward(
      definition.code,
      input.userId,
      definition.seasonId
    );
    if (
      definition.grantLimit !== null &&
      activeCount >= definition.grantLimit &&
      !(existing && !existing.revokedAt)
    ) {
      throw new HttpError(
        `Huy hiệu đã đạt giới hạn ${definition.grantLimit} người nhận`,
        409
      );
    }

    const award = await repository.grantAward({
      badgeCode: definition.code,
      userId: input.userId,
      seasonId: definition.seasonId,
      note: input.note,
      awardedBy: actor,
    });
    emitDataChanged(['leaderboard', 'account']);
    return {
      userId: award.userId,
      displayName: user.displayName,
      source: award.source,
      ...(typeof award.metricValue === 'number' ? { metricValue: award.metricValue } : {}),
      ...(award.note ? { note: award.note } : {}),
      awardedAt: award.awardedAt.getTime(),
    };
  },

  async revoke(
    id: string,
    userId: string,
    actor = 'ADMIN',
    reason?: string
  ): Promise<void> {
    const definition = await requireDefinition(id);
    if (definition.tracking === 'LIVE') {
      throw new HttpError('Huy hiệu đương kim tự cập nhật, không thu hồi tay', 400);
    }
    const revoked = await repository.revokeAward(
      definition.code,
      userId,
      definition.seasonId,
      actor,
      reason
    );
    if (!revoked) throw new HttpError('Người chơi không có huy hiệu đang hiệu lực', 404);
    emitDataChanged(['leaderboard', 'account']);
  },

  async listAwards(
    id: string,
    page = 1,
    limit = 20
  ): Promise<{ awards: BadgeAwardView[]; total: number; page: number; totalPages: number }> {
    const definition = await requireDefinition(id);
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const { awards, total } = await repository.listAwardsForBadge(
      definition.code,
      safePage,
      safeLimit,
      definition.seasonId
    );
    const profiles = await userRepository.findProfilesByIds(
      awards.map((award) => award.userId)
    );
    const nameById = new Map(profiles.map((profile) => [profile.id, profile.displayName]));

    return {
      awards: awards.map((award) => ({
        userId: award.userId,
        displayName: nameById.get(award.userId),
        source: award.source,
        ...(typeof award.metricValue === 'number' ? { metricValue: award.metricValue } : {}),
        ...(award.note ? { note: award.note } : {}),
        awardedAt: award.awardedAt.getTime(),
        ...(award.revokedAt ? { revokedAt: award.revokedAt.getTime() } : {}),
      })),
      total,
      page: safePage,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    };
  },

  async getBadgeViewsForUsers(
    userIds: string[],
    seasonId = BADGE_SEASON_ALL
  ): Promise<Map<string, BadgeView[]>> {
    const ids = [...new Set(userIds.filter(Boolean))];
    const result = new Map<string, BadgeView[]>();
    if (ids.length === 0) return result;

    const [definitions, awards] = await Promise.all([
      repository.listActiveDefinitions(),
      repository.listActiveAwardsForUsers(ids, seasonId),
    ]);
    const definitionByCode = new Map(
      definitions.map((definition) => [definition.code, definition])
    );

    for (const award of awards) {
      const definition = definitionByCode.get(award.badgeCode);
      if (!definition) continue;
      const views = result.get(award.userId) || [];
      views.push(toBadgeView(definition, award));
      result.set(award.userId, views);
    }

    for (const [userId, views] of result) {
      result.set(userId, sortBadgeViews(views, definitionByCode));
    }
    return result;
  },

  async getBadgeViewsForUser(
    userId: string,
    seasonId = BADGE_SEASON_ALL
  ): Promise<BadgeView[]> {
    const map = await this.getBadgeViewsForUsers([userId], seasonId);
    return map.get(userId) || [];
  },

  async uploadIcon(input: {
    data: Buffer;
    mimeType?: string;
  }): Promise<{ url: string }> {
    const url = await saveBadgeIcon(input);
    return { url };
  },
};
