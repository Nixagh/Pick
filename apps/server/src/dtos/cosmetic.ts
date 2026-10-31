import { z } from 'zod';

export const EquipCosmeticSchema = z.object({
  slot: z.enum(['frame', 'accessory', 'nameplate', 'nameColor', 'nameFont']),
  itemId: z.string().trim().min(1).max(60).nullable(),
});

export const GachaPullSchema = z.object({
  count: z.union([z.literal(1), z.literal(10)]),
  requestId: z.string().trim().min(8).max(80),
});

const AdminUserRefFields = {
  user: z.string().trim().min(1).max(60).optional(),
  userId: z.string().trim().min(1).max(40).optional(),
  username: z.string().trim().min(1).max(40).optional(),
};

const hasUserRef = (value: { user?: string; userId?: string; username?: string }) =>
  Boolean(value.user || value.userId || value.username);

export const AdminGrantCosmeticSchema = z
  .object({
    ...AdminUserRefFields,
    itemId: z.string().trim().min(1).max(60),
  })
  .refine(hasUserRef, { message: 'Cần nhập User ID hoặc username' });

export const AdminAdjustTokensSchema = z
  .object({
    ...AdminUserRefFields,
    amount: z.number().int().min(-100_000).max(100_000),
    note: z.string().trim().max(300).optional().default(''),
  })
  .refine(hasUserRef, { message: 'Cần nhập User ID hoặc username' });
