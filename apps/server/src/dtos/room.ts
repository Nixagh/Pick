import { z } from 'zod';

// ============================================
// Zod Schemas - Runtime validation
// ============================================

export const CreateRoomSchema = z.object({
  hostDisplayName: z.string().min(1).max(50),
  hostScore: z.number().int().min(0).max(30).optional().default(15),
  configOverrides: z.object({
    maxPlayers: z.number().int().min(2).max(20).optional(),
    numCaptains: z.number().int().min(2).max(10).optional(),
    captainSelectionMethod: z.enum(['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER']).optional(),
    draftPattern: z.array(z.number().int().min(1).max(20)).min(1).max(20).optional(),
    turnTimeout: z.number().int().min(0).max(600).optional(),
    firstPickCaptainIndex: z.number().int().min(0).max(1).optional(),
    team1Name: z.string().max(50).optional(),
    team2Name: z.string().max(50).optional(),
    teamColors: z.tuple([z.string().min(1).max(20), z.string().min(1).max(20)]).optional(),
    allowManualCaptain: z.boolean().optional(),
    chatConfig: z.object({
      enabled: z.boolean(),
      message: z.string().max(200),
      speed: z.number().min(1).max(120),
      opacity: z.number().min(0.1).max(1),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    }).optional(),
    spinMode: z.enum(['TRADITIONAL', 'NEW_V2']).optional(),
    spinTheme: z.enum(['DAY', 'NIGHT', 'GLOOMY']).optional(),
    eventProbabilities: z.object({
      ufo: z.number().min(0).max(1),
      lightning: z.number().min(0).max(1),
      sunbeam: z.number().min(0).max(1),
      police: z.number().min(0).max(1),
      tornado: z.number().min(0).max(1),
    }).optional(),
  }).strict().optional(),
});

// Patch cấu hình phòng: mọi field đều optional nhưng phải đúng kiểu và không có field lạ
export const RoomConfigPatchSchema = z.object({
  maxPlayers: z.number().int().min(2).max(20).optional(),
  numCaptains: z.number().int().min(2).max(10).optional(),
  captainSelectionMethod: z.enum(['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER']).optional(),
  draftPattern: z.array(z.number().int().min(1).max(20)).min(1).max(20).optional(),
  turnTimeout: z.number().int().min(0).max(600).optional(),
  firstPickCaptainIndex: z.number().int().min(0).max(1).optional(),
  team1Name: z.string().max(50).optional(),
  team2Name: z.string().max(50).optional(),
  teamColors: z.tuple([z.string().min(1).max(20), z.string().min(1).max(20)]).optional(),
  allowManualCaptain: z.boolean().optional(),
  chatConfig: z.object({
    enabled: z.boolean(),
    message: z.string().max(200),
    speed: z.number().min(1).max(120),
    opacity: z.number().min(0.1).max(1),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }).optional(),
  spinMode: z.enum(['TRADITIONAL', 'NEW_V2']).optional(),
  spinTheme: z.enum(['DAY', 'NIGHT', 'GLOOMY']).optional(),
  eventProbabilities: z.object({
    ufo: z.number().min(0).max(1),
    lightning: z.number().min(0).max(1),
    sunbeam: z.number().min(0).max(1),
    police: z.number().min(0).max(1),
    tornado: z.number().min(0).max(1),
  }).optional(),
}).strict();

export const UpdateRoomConfigSchema = RoomConfigPatchSchema.refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Cấu hình không được để trống' }
);

export const JoinRoomSchema = z.object({
  roomCode: z.string().toUpperCase().length(6),
  displayName: z.string().min(1).max(50),
  socketId: z.string().min(1),
  score: z.number().int().min(0).max(30).optional().default(15),
  userId: z.string().uuid().optional(),
  avatarUrl: z.string().optional(),
});

export const UpdatePlayerProfileSchema = z.object({
  score: z.number().int().min(0).max(30).optional(),
  avatarUrl: z.string().optional(),
});

export const AddManualPlayerSchema = z.object({
  displayName: z.string().min(1).max(50),
  score: z.number().int().min(0).max(30),
});

export const AssignCaptainsSchema = z.object({
  captainIds: z.array(z.string().uuid()).min(1),
});

export const StartDraftSchema = z.object({
  firstPickCaptainIndex: z.number().int().min(0).max(1).optional(),
});

export const MakePickSchema = z.object({
  selectedPlayerId: z.string().uuid(),
});

// ============================================
// Types - TypeScript definitions
// ============================================

export interface CreateRoom {
  hostDisplayName: string;
  hostScore?: number;
  configOverrides?: RoomConfigOverrides;
}

export interface RoomConfigOverrides {
  maxPlayers?: number;
  numCaptains?: number;
  captainSelectionMethod?: 'HOST_SELECT' | 'RANDOM';
  draftPattern?: number[];
  turnTimeout?: number;
  firstPickCaptainIndex?: number;
  team1Name?: string;
  team2Name?: string;
  teamColors?: [string, string];
}

export interface JoinRoom {
  roomCode: string;
  displayName: string;
  socketId: string;
  score?: number;
  userId?: string;
  avatarUrl?: string;
}

export interface UpdatePlayerProfile {
  score?: number;
  avatarUrl?: string;
}

export interface AddManualPlayer {
  displayName: string;
  score: number;
}

export interface AssignCaptains {
  captainIds: string[];
}

export interface StartDraft {
  firstPickCaptainIndex?: number;
}

export interface MakePick {
  selectedPlayerId: string;
}