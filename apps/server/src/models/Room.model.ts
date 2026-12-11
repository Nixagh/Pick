import { Schema, model, Document, Types } from 'mongoose';
import { RoomStatus, CaptainSelectionMethod, CaptainTierPickMode } from '@banpick/shared';
import { PlayerSchema, IPlayer } from './schemas/Player.schema';
import { CaptainSchema, ICaptain } from './schemas/Captain.schema';
import { TeamSchema, ITeam } from './schemas/Team.schema';
import { DraftStateSchema, IDraftState } from './schemas/DraftState.schema';
import { MatchSummarySchema, IMatchSummary } from './schemas/MatchSummary.schema';
import { PlayerCosmeticsSchema } from './schemas/Cosmetics.schema';
import { BetRulesByFormatSchema, RandomFormatWeightsSchema } from './schemas/BetRules.schema';
import { PaymentRulesByFormatSchema } from './schemas/PaymentRules.schema';
import type { BetFormatRules, PaymentFormatRules, PlayerCosmetics } from '@banpick/shared';

export interface IRoom extends Document {
  code: string;
  hostId: Types.ObjectId | string;
  hostDisplayName: string;
  status: RoomStatus;
  config: {
    maxPlayers: number;
    numCaptains: number;
    teamFormat?: 'SOLO' | 'DUO' | 'SQUAD' | 'RANDOM';
    resolvedTeamFormat?: 'SOLO' | 'DUO' | 'SQUAD';
    captainSelectionMethod: CaptainSelectionMethod;
    captainTierPickMode?: CaptainTierPickMode;
    teamAssignmentMode?: 'CAPTAIN_DRAFT' | 'AUTO_TIER';
    draftPattern: number[];
    turnTimeout: number;
    firstPickCaptainIndex: number;
    team1Name: string;
    team2Name: string;
    teamNames?: string[];
    teamColors: string[];
    spinMode?: 'TRADITIONAL' | 'NEW_V2';
    spinTheme?: 'DAY' | 'NIGHT' | 'GLOOMY';
    eventProbabilities?: {
      ufo: number;
      lightning: number;
      sunbeam: number;
      police: number;
      tornado: number;
      skibidi: number;
      hunter: number;
    };
    playerSelectionMode?: 'UNIFORM' | 'RECENT_WINDOW';
    playerSelectionWindowSize?: number;
    playerSelectionFullWindowPolicy?: 'ALLOW' | 'REST';
    playerSelectionWeights?: number[];
    playerSelectionZeroGuarantee?: boolean;
    playerSelectionLossStreakRest?: boolean;
    playerSelectionLossStreakCount?: number;
    randomFormatWeights?: Record<'SOLO' | 'DUO' | 'SQUAD', number>;
    randomSquadCaptainDraft?: boolean;
    betRules?: Record<'SOLO' | 'DUO' | 'SQUAD', BetFormatRules>;
    paymentRules?: Record<'SOLO' | 'DUO' | 'SQUAD', PaymentFormatRules>;
    minigameEnabled?: boolean;
    minigameMode?: 'FIRST_PICK' | 'EACH_PICK';
    clanPickMode?: 'HOST_REROLL' | 'CAPTAIN_PICK';
    clanPickAllowDuplicates?: boolean;
  };
  players: IPlayer[];
  spinResultPlayerIds: string[];
  selectedCaptainIds?: string[];
  availablePlayerIds: string[];
  captains: ICaptain[];
  teams: ITeam[];
  draftState?: IDraftState;
  matchSummary?: IMatchSummary;
  bets?: {
    playerId: string;
    userId?: string;
    displayName: string;
    avatarUrl?: string;
    cosmetics?: PlayerCosmetics;
    teamId: string;
    timestamp: number;
  }[];
  betsLocked?: boolean;
  betsLockedAt?: number;
  posterUrl?: string;
  posterThumbUrl?: string;
  posterVersion?: number;
  serverTimeMs: number;
  createdAt: Date;
  updatedAt: Date;
}

// Config embedded schema
const ConfigSchema = new Schema({
  maxPlayers: { type: Number, required: true, min: 2, max: 20 },
  numCaptains: { type: Number, required: true, min: 1, max: 10 },
  teamFormat: { type: String, enum: ['SOLO', 'DUO', 'SQUAD', 'RANDOM'], default: undefined },
  resolvedTeamFormat: { type: String, enum: ['SOLO', 'DUO', 'SQUAD'], default: undefined },
  captainSelectionMethod: { type: String, enum: ['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER'], required: true },
  captainTierPickMode: { type: String, enum: ['RANDOM', 'TIER_1', 'TIER_2'], default: 'RANDOM' },
  teamAssignmentMode: { type: String, enum: ['CAPTAIN_DRAFT', 'AUTO_TIER'], default: 'CAPTAIN_DRAFT' },
  draftPattern: { type: [Number], required: true },
  turnTimeout: { type: Number, required: true, min: 0 },
  firstPickCaptainIndex: { type: Number, required: true, min: 0, max: 9 },
  team1Name: { type: String, required: true, trim: true },
  team2Name: { type: String, required: true, trim: true },
  teamNames: { type: [String], default: undefined },
  teamColors: { type: [String], required: true },
  spinMode: { type: String, enum: ['TRADITIONAL', 'NEW_V2'], default: 'TRADITIONAL' },
  spinTheme: { type: String, enum: ['DAY', 'NIGHT', 'GLOOMY'], default: 'GLOOMY' },
  eventProbabilities: {
    ufo: { type: Number, default: 0.5 },
    lightning: { type: Number, default: 0.1 },
    sunbeam: { type: Number, default: 0.08 },
    police: { type: Number, default: 0.08 },
    tornado: { type: Number, default: 0.07 },
    skibidi: { type: Number, default: 0.12 },
    hunter: { type: Number, default: 0.05 },
  },
  playerSelectionMode: { type: String, enum: ['UNIFORM', 'RECENT_WINDOW'], default: 'RECENT_WINDOW' },
  playerSelectionWindowSize: { type: Number, default: 5, min: 1, max: 20 },
  playerSelectionFullWindowPolicy: { type: String, enum: ['ALLOW', 'REST'], default: 'ALLOW' },
  playerSelectionWeights: { type: [Number], default: undefined },
  playerSelectionZeroGuarantee: { type: Boolean, default: false },
  minigameEnabled: { type: Boolean, default: false },
  minigameMode: { type: String, enum: ['FIRST_PICK', 'EACH_PICK'], default: 'FIRST_PICK' },
  clanPickMode: { type: String, enum: ['HOST_REROLL', 'CAPTAIN_PICK'], default: 'HOST_REROLL' },
  clanPickAllowDuplicates: { type: Boolean, default: false },
  playerSelectionLossStreakRest: { type: Boolean, default: true },
  playerSelectionLossStreakCount: { type: Number, default: 3, min: 2, max: 10 },
  randomFormatWeights: { type: RandomFormatWeightsSchema, default: undefined },
  randomSquadCaptainDraft: { type: Boolean, default: undefined },
  betRules: { type: BetRulesByFormatSchema, default: undefined },
  paymentRules: { type: PaymentRulesByFormatSchema, default: undefined },
});

const BetSchema = new Schema({
  playerId: { type: String, required: true },
  userId: { type: String },
  displayName: { type: String, required: true },
  avatarUrl: { type: String },
  cosmetics: { type: PlayerCosmeticsSchema, default: undefined },
  teamId: { type: String, required: true },
  timestamp: { type: Number, required: true },
}, { _id: false });

export const RoomSchema = new Schema<IRoom>({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  hostId: { type: Schema.Types.Mixed, required: true },
  hostDisplayName: { type: String, required: true, trim: true },
  status: { type: String, enum: ['WAITING', 'SPINNING', 'CAPTAIN_PICK', 'MINIGAME', 'DRAFTING', 'FINISHED'], required: true },
  config: { type: ConfigSchema, required: true },
  players: { type: [PlayerSchema], required: true },
  spinResultPlayerIds: { type: [String], required: true },
  selectedCaptainIds: { type: [String] },
  availablePlayerIds: { type: [String], required: true },
  captains: { type: [CaptainSchema], required: true },
  teams: { type: [TeamSchema], required: true },
  draftState: { type: DraftStateSchema },
  matchSummary: { type: MatchSummarySchema },
  bets: { type: [BetSchema], default: [] },
  betsLocked: { type: Boolean, default: false },
  betsLockedAt: { type: Number },
  posterUrl: { type: String, default: undefined },
  posterThumbUrl: { type: String, default: undefined },
  posterVersion: { type: Number, default: undefined },
  serverTimeMs: { type: Number, default: Date.now },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Indexes (unique: true already set in schema definition for code field)
RoomSchema.index({ status: 1 });
RoomSchema.index({ 'hostId': 1 });
RoomSchema.index({ 'matchSummary.finishedAt': -1 });
// Phục vụ danh sách/tìm kiếm lịch sử: lọc status rồi sắp theo thời điểm kết thúc
RoomSchema.index({ status: 1, 'matchSummary.finishedAt': -1, createdAt: -1 });

// Hooks
RoomSchema.pre('save', async function () {
  this.serverTimeMs = Date.now();
  this.updatedAt = new Date();
});

export const RoomModel = model<IRoom>('Room', RoomSchema);