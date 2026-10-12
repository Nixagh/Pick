# Tài Liệu Thiết Kế DTO - BanPick System

## 1. Tổng Quan

DTO (Data Transfer Objects) là các interface/type definitions dùng để:
- **Validate input** từ client
- **Transform data** giữa database và API response
- **Type-safe communication** giữa frontend và backend

**Lưu ý:** Đặt tên DTO không có hậu tố `Dto` (theo yêu cầu project)

---

## 2. Cấu Trúc Thư Mục DTOs

```
apps/server/src/dtos/
├── index.ts                # Barrel exports
├── room.ts                 # Room-related DTOs
├── player.ts               # Player-related DTOs
├── response.ts             # Response DTOs (for API)
└── validation.ts           # Zod schemas for validation
```

---

## 3. Input DTOs (Request DTOs)

### 3.1 Room Creation DTO

```typescript
// room.dto.ts
import { IsString, IsOptional, IsInt, Min, Max, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { z } from 'zod';

// Zod schema (preferred for validation)
export const CreateRoomSchema = z.object({
  hostDisplayName: z.string().min(1).max(50),
  hostScore: z.number().int().min(0).max(30).optional().default(15),
  configOverrides: z.object({
    maxPlayers: z.number().int().min(2).max(20).optional(),
    numCaptains: z.number().int().min(1).max(10).optional(),
    captainSelectionMethod: z.enum(['HOST_SELECT', 'RANDOM']).optional(),
    draftPattern: z.array(z.number().int().min(1)).optional(),
    turnTimeout: z.number().int().min(0).optional(),
    firstPickCaptainIndex: z.number().int().min(0).max(1).optional(),
    team1Name: z.string().max(50).optional(),
    team2Name: z.string().max(50).optional(),
    teamColors: z.tuple([z.string(), z.string()]).optional(),
  }).optional(),
});

export type CreateRoomInput = z.infer<typeof CreateRoomSchema>;

// Class-validator version (nếu bạn thích decorators, không dùng hậu tố Dto)
export class CreateRoom {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  hostDisplayName: string;

  @IsInt()
  @Min(0)
  @Max(30)
  @IsOptional()
  hostScore?: number;

  @ValidateNested()
  @Type(() => RoomConfigOverrides)
  @IsOptional()
  configOverrides?: RoomConfigOverrides;
}

export class RoomConfigOverrides {
  @IsInt()
  @Min(2)
  @Max(20)
  @IsOptional()
  maxPlayers?: number;

  @IsInt()
  @Min(1)
  @Max(10)
  @IsOptional()
  numCaptains?: number;

  @IsString()
  @IsOptional()
  captainSelectionMethod?: 'HOST_SELECT' | 'RANDOM';

  @IsArray()
  @IsInt({ each: true })
  @Min(1)
  @IsOptional()
  draftPattern?: number[];

  @IsInt()
  @Min(0)
  @IsOptional()
  turnTimeout?: number;

  @IsInt()
  @Min(0)
  @Max(1)
  @IsOptional()
  firstPickCaptainIndex?: number;

  @IsString()
  @MaxLength(50)
  @IsOptional()
  team1Name?: string;

  @IsString()
  @MaxLength(50)
  @IsOptional()
  team2Name?: string;

  @IsArray()
  @IsString({ each: true })
  @Length(2, 2)
  @IsOptional()
  teamColors?: [string, string];
}
```

### 3.2 Room Join DTO

```typescript
// room.dto.ts
export const JoinRoomSchema = z.object({
  roomCode: z.string().toUpperCase().length(6),
  displayName: z.string().min(1).max(50),
  socketId: z.string().min(1),
  score: z.number().int().min(0).max(30).optional().default(15),
  userId: z.string().uuid().optional(),
  avatarUrl: z.string().optional(),
});

export type JoinRoomInput = z.infer<typeof JoinRoomSchema>;

export class JoinRoomDto {
  @IsString()
  @Length(6, 6)
  roomCode: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  displayName: string;

  @IsString()
  @MinLength(1)
  socketId: string;

  @IsInt()
  @Min(0)
  @Max(30)
  @IsOptional()
  score?: number;

  @IsString()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200000) // Limit avatar URL size
  avatarUrl?: string;
}
```

### 3.3 Player Profile Update DTO

```typescript
// player.dto.ts
export const UpdatePlayerProfileSchema = z.object({
  score: z.number().int().min(0).max(30).optional(),
  avatarUrl: z.string().optional(),
});

export type UpdatePlayerProfileInput = z.infer<typeof UpdatePlayerProfileSchema>;

export class UpdatePlayerProfile {
  @IsInt()
  @Min(0)
  @Max(30)
  @IsOptional()
  score?: number;

  @IsString()
  @IsOptional()
  @MaxLength(200000)
  avatarUrl?: string;
}
```

### 3.4 Manual Player Add DTO

```typescript
// player.dto.ts
export const AddManualPlayerSchema = z.object({
  displayName: z.string().min(1).max(50),
  score: z.number().int().min(0).max(30),
});

export type AddManualPlayerInput = z.infer<typeof AddManualPlayerSchema>;

export class AddManualPlayer {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  displayName: string;

  @IsInt()
  @Min(0)
  @Max(30)
  score: number;
}
```

### 3.5 Captain Assignment DTO

```typescript
// room.dto.ts
export const AssignCaptainsSchema = z.object({
  captainIds: z.array(z.string().uuid()).min(1),
});

export type AssignCaptainsInput = z.infer<typeof AssignCaptainsSchema>;

export class AssignCaptains {
  @IsArray()
  @IsUUID('4', { each: true })
  captainIds: string[];
}
```

### 3.6 Draft Start DTO

```typescript
// room.dto.ts
export const StartDraftSchema = z.object({
  firstPickCaptainIndex: z.number().int().min(0).max(1).optional(),
});

export type StartDraftInput = z.infer<typeof StartDraftSchema>;

export class StartDraft {
  @IsInt()
  @Min(0)
  @Max(1)
  @IsOptional()
  firstPickCaptainIndex?: number;
}
```

### 3.7 Pick Selection DTO

```typescript
// room.dto.ts
export const MakePickSchema = z.object({
  selectedPlayerId: z.string().uuid(),
});

export type MakePickInput = z.infer<typeof MakePickSchema>;

export class MakePick {
  @IsUUID('4')
  selectedPlayerId: string;
}
```

---

## 4. Response DTOs (API Response)

### 4.1 Player Basic DTO

```typescript
// response.dto.ts
export class PlayerBasicDto {
  id: string;
  displayName: string;
  score: number;
  avatarUrl?: string;
  isManual: boolean;
  status: 'IN_WAITING' | 'IN_SPIN_RESULT' | 'CAPTAIN' | 'PICKED' | 'BENCH';
  teamId?: string;
  teamColor?: string;
  isCaptain?: boolean;
  pickedAt?: number; // timestamp

  constructor(roomPlayer: RoomPlayer) {
    this.id = roomPlayer.id;
    this.displayName = roomPlayer.displayName;
    this.score = roomPlayer.score;
    this.avatarUrl = roomPlayer.avatarUrl;
    this.isManual = roomPlayer.isManual;
    this.status = roomPlayer.status;
    this.teamId = roomPlayer.teamId;
    this.teamColor = roomPlayer.teamColor;
    this.isCaptain = roomPlayer.isCaptain;
    this.pickedAt = roomPlayer.pickedAt instanceof Date 
      ? roomPlayer.pickedAt.getTime() 
      : roomPlayer.pickedAt;
  }
}
```

### 4.2 Captain Info DTO

```typescript
// response.dto.ts
export class CaptainInfoDto {
  playerId: string;
  displayName: string;
  teamIndex: number;
  score: number;
  avatarUrl?: string;
  teamId?: string;

  constructor(captain: CaptainInfo) {
    this.playerId = captain.playerId;
    this.displayName = captain.displayName;
    this.teamIndex = captain.teamIndex;
    this.score = captain.score;
    this.avatarUrl = captain.avatarUrl;
    this.teamId = captain.teamId;
  }
}
```

### 4.3 Team Summary DTO

```typescript
// response.dto.ts
export class TeamSummaryDto {
  id: string;
  teamIndex: number;
  name: string;
  captainId: string;
  captainName: string;
  players: PlayerBasicDto[];
  totalScore: number;

  constructor(team: Team, allPlayers: Map<string, RoomPlayer>) {
    this.id = team.id;
    this.teamIndex = team.teamIndex;
    this.name = team.name;
    this.captainId = team.captainId;
    this.captainName = allPlayers.get(team.captainId)?.displayName || 'Unknown';
    this.players = team.players.map(p => new PlayerBasicDto(p));
    this.totalScore = team.totalScore;
  }
}
```

### 4.4 Match Summary DTO

```typescript
// response.dto.ts
export class MatchSummaryDto {
  teams: TeamSummaryDto[];
  teamScores: { teamIndex: number; name: string; score: number }[];
  scoreDiff: number;
  balanceTier: 'FAIR' | 'BALANCED' | 'SKILL_GAP';
  finishedAt: number;
  draftHistory?: DraftHistoryEntryDto[];
  durationMs?: number;

  constructor(summary: MatchSummary, allPlayers: Map<string, RoomPlayer>) {
    this.teams = summary.teams.map(t => new TeamSummaryDto(t, allPlayers));
    this.teamScores = summary.teamScores;
    this.scoreDiff = summary.scoreDiff;
    this.balanceTier = summary.balanceTier;
    this.finishedAt = summary.finishedAt;
    this.draftHistory = summary.draftHistory?.map(h => new DraftHistoryEntryDto(h));
    this.durationMs = summary.durationMs;
  }
}

export class DraftHistoryEntryDto {
  captainId: string;
  captainName: string;
  pickedPlayerId: string;
  pickedPlayerName: string;
  teamIndex: number;
  timestamp: number;
  isAutoPick?: boolean;

  constructor(history: DraftHistoryEntry) {
    this.captainId = history.captainId;
    this.captainName = history.captainName || 'Unknown';
    this.pickedPlayerId = history.pickedPlayerId;
    this.pickedPlayerName = history.pickedPlayerName;
    this.teamIndex = history.teamIndex;
    this.timestamp = history.timestamp;
    this.isAutoPick = history.isAutoPick;
  }
}
```

---

## 5. Validation Strategy

### 5.1 Zod Schema Validation (Recommended)

```typescript
// validation.ts
import { ZodError } from 'zod';

export const validateDto = <T>(schema: z.Schema<T>, data: unknown): T => {
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof ZodError) {
      const errors = error.errors.map(err => ({
        field: err.path.join('.'),
        message: err.message,
      }));
      throw new ValidationError('Validation failed', errors);
    }
    throw error;
  }
};

export class ValidationError extends Error {
  constructor(message: string, public errors: Array<{ field: string; message: string }>) {
    super(message);
    this.name = 'ValidationError';
  }
}
```

### 5.2 Usage in Controller

```typescript
// roomController.ts
import { validateDto } from '../dtos/validation';
import { CreateRoomSchema, JoinRoomSchema } from '../dtos/room.dto';

export const createRoom = async (req: Request, res: Response) => {
  try {
    const input = validateDto(CreateRoomSchema, req.body);
    const { room, hostPlayer } = roomService.createRoom(
      input.hostDisplayName,
      input.hostScore,
      input.configOverrides
    );
    
    res.status(201).json({
      room: mapRoomToDto(room),
      hostPlayer: mapPlayerToDto(hostPlayer),
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      res.status(400).json({ errors: error.errors });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
};

export const joinRoom = async (req: Request, res: Response) => {
  try {
    const input = validateDto(JoinRoomSchema, req.body);
    const { room, player } = roomService.joinRoom(
      input.roomCode,
      input.displayName,
      input.socketId,
      input.score,
      input.userId,
      input.avatarUrl
    );
    
    res.status(200).json({
      room: mapRoomToDto(room),
      player: mapPlayerToDto(player),
    });
  } catch (error) {
    res.status(error instanceof ValidationError ? 400 : 500).json({ error: error.message });
  }
};
```

---

## 6. DTO Mapping Helper

```typescript
// dtoMapper.ts
export const mapRoomToDto = (room: RoomState): RoomDto => ({
  code: room.code,
  status: room.status,
  hostId: room.hostId,
  hostDisplayName: room.hostDisplayName,
  config: room.config,
  allPlayers: room.allPlayers.map(mapPlayerToDto),
  spinResultPlayerIds: room.spinResultPlayerIds,
  selectedCaptainIds: room.selectedCaptainIds,
  availablePlayerIds: room.availablePlayerIds,
  captains: room.captains.map(mapCaptainToDto),
  teams: Object.fromEntries(
    Object.entries(room.teams).map(([key, team]) => [key, mapTeamToDto(team)])
  ),
  draftState: room.draftState ? mapDraftStateToDto(room.draftState) : null,
  matchSummary: room.matchSummary ? mapMatchSummaryToDto(room.matchSummary) : null,
});

export const mapPlayerToDto = (player: Player): PlayerBasicDto => ({
  id: player.id,
  displayName: player.displayName,
  score: player.score,
  avatarUrl: player.avatarUrl,
  isManual: player.isManual,
  status: player.status,
  isCaptain: player.isCaptain,
  teamId: player.teamId,
  teamColor: player.teamColor,
  pickedAt: player.pickedAt instanceof Date ? player.pickedAt.getTime() : player.pickedAt,
});

export const mapCaptainToDto = (captain: CaptainInfo): CaptainInfoDto => ({
  playerId: captain.playerId,
  displayName: captain.displayName,
  teamIndex: captain.teamIndex,
  score: captain.score,
  avatarUrl: captain.avatarUrl,
});

export const mapTeamToDto = (team: Team): TeamSummaryDto => ({
  id: team.id,
  teamIndex: team.teamIndex,
  name: team.name,
  captainId: team.captainId,
  players: team.players.map(mapPlayerToDto),
  totalScore: team.totalScore,
});

export const mapDraftStateToDto = (draftState: DraftState): DraftStateDto => ({
  currentStepIndex: draftState.currentStepIndex,
  currentCaptainIndex: draftState.currentCaptainIndex,
  currentTurnCaptainId: draftState.currentTurnCaptainId,
  picksRemainingInStep: draftState.picksRemainingInStep,
  turnDeadlineMs: draftState.turnDeadlineMs,
  firstPickCaptainIndex: draftState.firstPickCaptainIndex,
  history: draftState.history.map(mapDraftHistoryToDto),
});

export const mapDraftHistoryToDto = (history: DraftHistoryEntry): DraftHistoryEntryDto => ({
  captainId: history.captainId,
  pickedPlayerId: history.pickedPlayerId,
  pickedPlayerName: history.pickedPlayerName,
  teamIndex: history.teamIndex,
  timestamp: history.timestamp,
  isAutoPick: history.isAutoPick,
});

export const mapMatchSummaryToDto = (summary: MatchSummary): MatchSummaryDto => ({
  teams: summary.teams.map(mapTeamToDto),
  teamScores: summary.teamScores,
  scoreDiff: summary.scoreDiff,
  balanceTier: summary.balanceTier,
  finishedAt: summary.finishedAt,
  draftHistory: summary.draftHistory?.map(mapDraftHistoryToDto),
  durationMs: summary.durationMs,
});
```

---

## 7. Best Practices

### 7.1 Naming Convention
- Input DTOs: `Verb` + `Entity` + `Dto` (e.g., `CreateRoomDto`, `UpdatePlayerDto`)
- Response DTOs: `Entity` + `Dto` (e.g., `RoomDto`, `PlayerDto`)
- Zod Schemas: `Entity` + `Schema` (e.g., `CreateRoomSchema`, `JoinRoomSchema`)

### 7.2 Validation Rules
- Always validate input data before processing
- Use Zod schemas for complex validation
- Return clear error messages with field names
- Use appropriate HTTP status codes (400 for validation errors)

### 7.3 Data Transformation
- Convert Date objects to timestamps in responses
- Exclude sensitive data (passwords, internal IDs)
- Use lean objects for performance
- Map database fields to API-friendly names

---

## 8. Testing DTOs

```typescript
// dto.validation.test.ts
import { validateDto } from './validation';
import { CreateRoomSchema, JoinRoomSchema } from './room.dto';

describe('DTO Validation', () => {
  describe('CreateRoomSchema', () => {
    it('should validate valid data', () => {
      const validData = {
        hostDisplayName: 'John Doe',
        hostScore: 1000,
        configOverrides: {
          maxPlayers: 8,
          numCaptains: 2,
        },
      };
      expect(() => validateDto(CreateRoomSchema, validData)).not.toThrow();
    });

    it('should reject invalid displayName', () => {
      const invalidData = {
        hostDisplayName: '', // Empty
        hostScore: 1000,
      };
      expect(() => validateDto(CreateRoomSchema, invalidData)).toThrow('Required');
    });

    it('should reject invalid score', () => {
      const invalidData = {
        hostDisplayName: 'John Doe',
        hostScore: 100, // Too high
      };
      expect(() => validateDto(CreateRoomSchema, invalidData)).toThrow('less than or equal to 30');
    });
  });

  describe('JoinRoomSchema', () => {
    it('should validate valid data', () => {
      const validData = {
        roomCode: 'ABC123',
        displayName: 'Jane Doe',
        socketId: 'socket-123',
        score: 800,
        userId: 'user-uuid',
      };
      expect(() => validateDto(JoinRoomSchema, validData)).not.toThrow();
    });
  });
});
```