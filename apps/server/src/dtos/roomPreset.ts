import { z } from 'zod';
import { RoomConfigPatchSchema } from './room';

const eventProbability = z.number().min(0).max(1);

/** Tỉ lệ % xuất hiện từng thể thức khi host chọn Ngẫu nhiên; tổng được chuẩn hóa lúc áp dụng. */
const formatPercent = z.number().int().min(0).max(100);

const betRuleEntry = z
  .object({
    betEnabled: z.boolean().optional(),
    handicapFactor: z.number().min(0).max(5).optional(),
    betWinRanks: z.array(z.number().int().min(1).max(8)).min(1).max(8).optional(),
    betTiePolicy: z.enum(['MERGE_SPLIT', 'STRICT_ORDER', 'VOID_GROUP']).optional(),
  })
  .strict();

const betRulesByFormat = z
  .object({
    SOLO: betRuleEntry.optional(),
    DUO: betRuleEntry.optional(),
    SQUAD: betRuleEntry.optional(),
  })
  .strict();

const paymentEntry = z
  .object({
    rankShares: z.array(z.number().min(0).max(100)).min(1).max(8).optional(),
    paymentOrder: z.enum(['BET_FIRST', 'RANK_FIRST', 'SEPARATE']).optional(),
    betLossFallback: z.enum(['TO_LOSER_TEAMS', 'LEAVE_EMPTY']).optional(),
    betUnitPercent: z.number().min(0).max(100).optional(),
    // zod .strict nên luật mang chip kéo thả phải khai báo, không snapshot trận bị preset chặn.
    calcSteps: z.array(z.enum(['BET', 'RANK', 'EXCEPTION'])).length(3).optional(),
    betInPot: z.boolean().optional(),
  })
  .strict();

const paymentRulesByFormat = z
  .object({
    SOLO: paymentEntry.optional(),
    DUO: paymentEntry.optional(),
    SQUAD: paymentEntry.optional(),
  })
  .strict();

/** Số đội cứng của từng thể thức — preset phải nhập đúng số mức % tương ứng. */
const PAYMENT_TEAM_COUNTS: Record<'SOLO' | 'DUO' | 'SQUAD', number> = { SOLO: 8, DUO: 4, SQUAD: 2 };

const validatePaymentShares = (value: z.infer<typeof paymentRulesByFormat>): string | null => {
  for (const [format, teamCount] of Object.entries(PAYMENT_TEAM_COUNTS)) {
    const shares = value[format as 'SOLO' | 'DUO' | 'SQUAD']?.rankShares;
    if (!shares) continue;
    if (shares.length !== teamCount) return `% chia tiền ${format} cần đúng ${teamCount} mức theo ${teamCount} đội`;
    const total = Math.round(shares.reduce((sum, item) => sum + item, 0) * 100) / 100;
    if (total !== 100) return `Tổng % chia tiền ${format} phải bằng 100%`;
  }
  return null;
};

/**
 * Preset = toàn bộ cấu hình phòng: field host + cấu hình admin (xác suất sự kiện,
 * cửa sổ/policy/dãy trọng số/guarantee chọn Top). Admin tạo bằng cách chụp cấu hình
 * phòng đang cấu hình hoặc nhập tay trong tab Preset.
 */
export const RoomPresetConfigSchema = RoomConfigPatchSchema.extend({
  teamFormat: z.enum(['SOLO', 'DUO', 'SQUAD', 'RANDOM']).optional(),
  eventProbabilities: z
    .object({
      ufo: eventProbability.optional(),
      lightning: eventProbability.optional(),
      sunbeam: eventProbability.optional(),
      police: eventProbability.optional(),
      tornado: eventProbability.optional(),
      skibidi: eventProbability.optional(),
      hunter: eventProbability.optional(),
    })
    .optional(),
  playerSelectionWindowSize: z.number().int().min(1).max(20).optional(),
  playerSelectionFullWindowPolicy: z.enum(['ALLOW', 'REST']).optional(),
  playerSelectionWeights: z
    .array(z.number().min(1).max(100))
    .min(1)
    .max(20)
    .optional(),
  playerSelectionZeroGuarantee: z.boolean().optional(),
  playerSelectionLossStreakRest: z.boolean().optional(),
  playerSelectionLossStreakCount: z.number().int().min(2).max(10).optional(),
  randomFormatWeights: z
    .object({ SOLO: formatPercent, DUO: formatPercent, SQUAD: formatPercent })
    .strict()
    .optional(),
  betRules: betRulesByFormat.optional(),
  paymentRules: paymentRulesByFormat.optional(),
})
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Preset cần ít nhất một tuỳ chỉnh',
  })
  .refine(
    (value) =>
      !value.playerSelectionWeights ||
      !value.playerSelectionWindowSize ||
      value.playerSelectionWeights.length === value.playerSelectionWindowSize,
    { message: 'Dãy trọng số phải có đúng N phần tử theo cửa sổ chọn Top' }
  )
  .refine(
    (value) => !value.randomFormatWeights || value.randomFormatWeights.SOLO + value.randomFormatWeights.DUO + value.randomFormatWeights.SQUAD === 100,
    { message: 'Tổng tỉ lệ thể thức ngẫu nhiên phải bằng 100%' }
  )
  .superRefine((value, ctx) => {
    if (!value.paymentRules) return;
    const issue = validatePaymentShares(value.paymentRules);
    if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
  });

export const RoomPresetInputSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    description: z.string().trim().max(120).optional(),
    order: z.number().int().min(0).max(999).optional(),
    config: RoomPresetConfigSchema,
  })
  .strict();

export type RoomPresetInput = z.infer<typeof RoomPresetInputSchema>;
