import { z } from 'zod';

// ============================================
// Zod Schemas - Runtime validation
// ============================================

// Patch cấu hình phòng: mọi field đều optional nhưng phải đúng kiểu và không có field lạ
export const RoomConfigPatchSchema = z.object({
  maxPlayers: z.number().int().min(2).max(20).optional(),
  numCaptains: z.number().int().min(2).max(10).optional(),
  teamFormat: z.enum(['SOLO', 'DUO', 'SQUAD', 'RANDOM']).optional(),
  captainSelectionMethod: z.enum(['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER']).optional(),
  captainTierPickMode: z.enum(['RANDOM', 'TIER_1', 'TIER_2']).optional(),
  teamAssignmentMode: z.enum(['CAPTAIN_DRAFT', 'AUTO_TIER']).optional(),
  playerSelectionMode: z.enum(['UNIFORM', 'RECENT_WINDOW']).optional(),
  minigameEnabled: z.boolean().optional(),
  minigameMode: z.enum(['FIRST_PICK', 'EACH_PICK']).optional(),
  clanPickMode: z.enum(['HOST_REROLL', 'CAPTAIN_PICK']).optional(),
  clanPickAllowDuplicates: z.boolean().optional(),
  draftPattern: z.array(z.number().int().min(1).max(20)).min(1).max(20).optional(),
  turnTimeout: z.number().int().min(0).max(600).optional(),
  firstPickCaptainIndex: z.number().int().min(0).max(9).optional(),
  team1Name: z.string().max(50).optional(),
  team2Name: z.string().max(50).optional(),
  teamNames: z.array(z.string().trim().max(50)).min(2).max(10).optional(),
  teamColors: z.array(z.string().trim().min(1).max(20)).min(2).max(10).optional(),
  spinMode: z.enum(['TRADITIONAL', 'NEW_V2']).optional(),
  spinTheme: z.enum(['DAY', 'NIGHT', 'GLOOMY']).optional(),
  eventProbabilities: z
    .object({
      ufo: z.number().min(0).max(1).optional(),
      lightning: z.number().min(0).max(1).optional(),
      sunbeam: z.number().min(0).max(1).optional(),
      police: z.number().min(0).max(1).optional(),
      tornado: z.number().min(0).max(1).optional(),
      skibidi: z.number().min(0).max(1).optional(),
      hunter: z.number().min(0).max(1).optional(),
    })
    .optional(),
}).strict();

export type RoomConfigPatch = z.infer<typeof RoomConfigPatchSchema>;

// Bản vá phải có ít nhất một field, tránh PATCH rỗng âm thầm không đổi gì
export const UpdateRoomConfigSchema = RoomConfigPatchSchema.refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Cấu hình không được để trống' }
);
