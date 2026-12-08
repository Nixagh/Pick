import { z } from 'zod';
import { RoomConfigPatchSchema } from './room';

const eventProbability = z.number().min(0).max(1);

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
  );

export const RoomPresetInputSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    description: z.string().trim().max(120).optional(),
    order: z.number().int().min(0).max(999).optional(),
    config: RoomPresetConfigSchema,
  })
  .strict();

export type RoomPresetInput = z.infer<typeof RoomPresetInputSchema>;
