import { z } from 'zod';
import { BADGE_GLYPH_KEYS } from '@banpick/shared';

const BadgeWindowSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ALL_TIME') }).strict(),
  z.object({ kind: z.literal('LAST_N'), size: z.number().int().min(1).max(100) }).strict(),
]);

const BadgeMetricSchema = z.enum([
  'wins',
  'losses',
  'draws',
  'matches',
  'avgPoints',
  'top1Count',
  'bestWinStreak',
  'mmr',
  'top3Count',
  'podiumRate',
  'avgPlacement',
  'bestPlacement',
  'worstPlacement',
  'cosmeticOwnedCount',
  'cosmeticCategoryCount',
  'cosmeticLegendaryPlusCount',
  'cosmeticMythicPlusCount',
  'gachaPulls',
  'equippedCosmeticSlots',
  'betCount',
  'betWins',
  'betWinRate',
  'minigamePlays',
  'minigameWins',
  'clanPickCount',
  'clanVariety',
  'winRate',
  'top1Rate',
  'totalPoints',
  'bestPoints',
  'worstPoints',
  'pointsSpread',
  'currentWinStreak',
  'bestLossStreak',
  'bestDrawStreak',
  'roundsPlayed',
  'betDraws',
  'minigameWinRate',
  'reactionBestMs',
  'mathBestScore',
  'typingBestMs',
  'tugBestScore',
  'stopBarBestError',
  'captainCount',
  'hostCount',
  'clanRepeatMax',
  'tokenBalance',
  'tokenEarned',
  'gachaLegendaryCount',
  'gachaMythicCount',
]);

const OptionalRuleParams = {
  minSample: z.number().int().min(0).max(10000).optional(),
  excludeProvisional: z.boolean().optional(),
  includeManualMatches: z.boolean().optional(),
};

const BadgeMetricFiltersSchema = z
  .object({
    role: z.enum(['CAPTAIN', 'MEMBER', 'HOST']).optional(),
    minigame: z.enum(['REACTION', 'MATH', 'TYPING', 'TUG', 'STOP_BAR']).optional(),
    minigameContext: z.enum(['FIRST_PICK', 'PICK']).optional(),
    clanId: z.string().trim().min(1).max(80).optional(),
    teamCount: z.number().int().min(2).max(4).optional(),
    betOutcome: z.enum(['WIN', 'LOSS', 'DRAW']).optional(),
  })
  .strict();

const BadgeRuleSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('TOP_METRIC'),
      metric: BadgeMetricSchema,
      order: z.enum(['ASC', 'DESC']),
      window: BadgeWindowSchema,
      ...OptionalRuleParams,
      filters: BadgeMetricFiltersSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('THRESHOLD'),
      metric: BadgeMetricSchema,
      comparator: z.enum(['GTE', 'LTE', 'EQ']),
      value: z.number().min(0).max(100000),
      window: BadgeWindowSchema.optional(),
      ...OptionalRuleParams,
      filters: BadgeMetricFiltersSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('STREAK'),
      result: z.enum(['WIN', 'LOSS', 'DRAW']),
      count: z.number().int().min(1).max(1000),
      window: BadgeWindowSchema.optional(),
      includeManualMatches: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('TOP1_COUNT'),
      count: z.number().int().min(1).max(10000),
      window: BadgeWindowSchema.optional(),
      includeManualMatches: z.boolean().optional(),
    })
    .strict(),
]);

const BadgeBaseSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_]{3,40}$/, 'Mã huy hiệu chỉ gồm A-Z, 0-9, _'),
    name: z.string().trim().min(2).max(60),
    description: z.string().trim().max(200).default(''),
    iconType: z.enum(['GLYPH', 'EMOJI', 'IMAGE']),
    iconValue: z.string().trim().min(1).max(300),
    color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Màu phải dạng #RRGGBB'),
    rarity: z
      .enum(['COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC', 'UNIQUE'])
      .default('COMMON'),
    awardMode: z.enum(['AUTO', 'MANUAL', 'BOTH']).default('AUTO'),
    tracking: z.enum(['PERMANENT', 'LIVE']).default('PERMANENT'),
    rule: BadgeRuleSchema.nullable().default(null),
    grantLimit: z.number().int().min(1).max(1000).nullable().default(null),
    tiePolicy: z.enum(['ALL_TIED', 'CUT_AT_N']).default('ALL_TIED'),
    tieBreak: z.enum(['DISPLAY_NAME', 'USER_ID']).default('DISPLAY_NAME'),
    active: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(10000).default(0),
  })
  .strict();

const validateDefinition = (
  value: z.infer<typeof BadgeBaseSchema>,
  ctx: z.RefinementCtx
): void => {
  const needsRule = value.awardMode === 'AUTO' || value.awardMode === 'BOTH';
  if (needsRule && !value.rule) {
    ctx.addIssue({
      code: 'custom',
      path: ['rule'],
      message: 'Huy hiệu tự động phải có điều kiện',
    });
  }
  if (value.awardMode === 'MANUAL' && value.rule) {
    ctx.addIssue({
      code: 'custom',
      path: ['rule'],
      message: 'Huy hiệu trao tay không dùng điều kiện tự động',
    });
  }
  if (value.tracking === 'LIVE' && value.awardMode !== 'AUTO') {
    ctx.addIssue({
      code: 'custom',
      path: ['tracking'],
      message: 'Huy hiệu đương kim chỉ dùng chế độ trao tự động',
    });
  }
  if (value.tracking === 'LIVE' && !value.rule) {
    ctx.addIssue({
      code: 'custom',
      path: ['rule'],
      message: 'Huy hiệu đương kim phải có điều kiện',
    });
  }
  if (value.rule?.type === 'TOP_METRIC' && value.grantLimit === null) {
    ctx.addIssue({
      code: 'custom',
      path: ['grantLimit'],
      message: 'Huy hiệu cao nhất/thấp nhất cần giới hạn số người nhận',
    });
  }

  if (value.iconType === 'GLYPH' && !BADGE_GLYPH_KEYS.includes(value.iconValue as any)) {
    ctx.addIssue({ code: 'custom', path: ['iconValue'], message: 'Glyph không hợp lệ' });
  }
  if (value.iconType === 'EMOJI' && Array.from(value.iconValue).length > 4) {
    ctx.addIssue({ code: 'custom', path: ['iconValue'], message: 'Emoji quá dài' });
  }
  if (value.iconType === 'IMAGE' && !value.iconValue.startsWith('/media/badges/')) {
    ctx.addIssue({
      code: 'custom',
      path: ['iconValue'],
      message: 'Ảnh huy hiệu phải được tải lên hệ thống',
    });
  }
};

export const CreateBadgeSchema = BadgeBaseSchema.superRefine(validateDefinition);

export const UpdateBadgeSchema = BadgeBaseSchema.omit({ code: true }).superRefine(
  (value, ctx) => validateDefinition({ ...value, code: 'UPDATE' }, ctx)
);

export const GrantBadgeSchema = z
  .object({
    userId: z.string().trim().min(1).max(64),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const RecalculateBadgeSchema = z
  .object({
    mode: z.enum(['ADD_ONLY', 'SYNC']).default('ADD_ONLY'),
  })
  .strict();

export const PreviewBadgeRuleSchema = z
  .object({
    rule: BadgeRuleSchema.nullable(),
    awardMode: z.enum(['AUTO', 'MANUAL', 'BOTH']).default('AUTO'),
    tracking: z.enum(['PERMANENT', 'LIVE']).default('PERMANENT'),
    grantLimit: z.number().int().min(1).max(1000).nullable().default(null),
    tiePolicy: z.enum(['ALL_TIED', 'CUT_AT_N']).default('ALL_TIED'),
    tieBreak: z.enum(['DISPLAY_NAME', 'USER_ID']).default('DISPLAY_NAME'),
  })
  .strict();

export type CreateBadgeDto = z.infer<typeof CreateBadgeSchema>;
export type UpdateBadgeDto = z.infer<typeof UpdateBadgeSchema>;
export type GrantBadgeDto = z.infer<typeof GrantBadgeSchema>;
export type RecalculateBadgeDto = z.infer<typeof RecalculateBadgeSchema>;
export type PreviewBadgeRuleDto = z.infer<typeof PreviewBadgeRuleSchema>;
