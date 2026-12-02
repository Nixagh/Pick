import { z } from 'zod';
import { RoomConfigPatchSchema } from './room';

/**
 * Preset chỉ được chứa field host có quyền patch. Bỏ eventProbabilities (admin) và
 * các field lựa chọn Top (admin snapshot) để preset không thể nâng quyền.
 */
export const RoomPresetConfigSchema = RoomConfigPatchSchema.omit({
  eventProbabilities: true,
}).refine((value) => Object.keys(value).length > 0, {
  message: 'Preset cần ít nhất một tuỳ chỉnh',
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
