import { Schema, model, Document, Types } from 'mongoose';
import { RoomStatus, CaptainSelectionMethod } from '@banpick/shared';
import { PlayerSchema, IPlayer } from './schemas/Player.schema';
import { CaptainSchema, ICaptain } from './schemas/Captain.schema';
import { TeamSchema, ITeam } from './schemas/Team.schema';
import { DraftStateSchema, IDraftState } from './schemas/DraftState.schema';
import { MatchSummarySchema, IMatchSummary } from './schemas/MatchSummary.schema';

export interface IRoom extends Document {
  code: string;
  hostId: Types.ObjectId | string;
  hostDisplayName: string;
  status: RoomStatus;
  config: {
    maxPlayers: number;
    numCaptains: number;
    captainSelectionMethod: CaptainSelectionMethod;
    draftPattern: number[];
    turnTimeout: number;
    firstPickCaptainIndex: number;
    team1Name: string;
    team2Name: string;
    teamColors: [string, string];
    allowManualCaptain?: boolean;
    spinMode?: 'TRADITIONAL' | 'NEW_V2';
    spinTheme?: 'DAY' | 'NIGHT' | 'GLOOMY';
    eventProbabilities?: {
      ufo: number;
      lightning: number;
      sunbeam: number;
      police: number;
      tornado: number;
    };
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
    displayName: string;
    avatarUrl?: string;
    teamId: 'team_1' | 'team_2';
    timestamp: number;
  }[];
  betsLocked?: boolean;
  betsLockedAt?: number;
  serverTimeMs: number;
  createdAt: Date;
  updatedAt: Date;
}

// Config embedded schema
const ConfigSchema = new Schema({
  maxPlayers: { type: Number, required: true, min: 2, max: 20 },
  numCaptains: { type: Number, required: true, min: 1, max: 10 },
  captainSelectionMethod: { type: String, enum: ['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER'], required: true },
  draftPattern: { type: [Number], required: true },
  turnTimeout: { type: Number, required: true, min: 0 },
  firstPickCaptainIndex: { type: Number, required: true, min: 0, max: 1 },
  team1Name: { type: String, required: true, trim: true },
  team2Name: { type: String, required: true, trim: true },
  teamColors: { type: [String], required: true, length: 2 },
  allowManualCaptain: { type: Boolean, default: false },
  spinMode: { type: String, enum: ['TRADITIONAL', 'NEW_V2'], default: 'TRADITIONAL' },
  spinTheme: { type: String, enum: ['DAY', 'NIGHT', 'GLOOMY'], default: 'GLOOMY' },
  eventProbabilities: {
    ufo: { type: Number, default: 0.72 },
    lightning: { type: Number, default: 0.07 },
    sunbeam: { type: Number, default: 0.07 },
    police: { type: Number, default: 0.07 },
    tornado: { type: Number, default: 0.07 },
  },
  chatConfig: {
    enabled: { type: Boolean, default: false },
    message: { type: String, default: '' },
    speed: { type: Number, default: 15 },
    opacity: { type: Number, default: 0.8 },
    color: { type: String, default: '#ffffff' },
  },
});

const BetSchema = new Schema({
  playerId: { type: String, required: true },
  displayName: { type: String, required: true },
  avatarUrl: { type: String },
  teamId: { type: String, enum: ['team_1', 'team_2'], required: true },
  timestamp: { type: Number, required: true },
}, { _id: false });

export const RoomSchema = new Schema<IRoom>({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  hostId: { type: Schema.Types.Mixed, required: true },
  hostDisplayName: { type: String, required: true, trim: true },
  status: { type: String, enum: ['WAITING', 'SPINNING', 'CAPTAIN_PICK', 'DRAFTING', 'FINISHED'], required: true },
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

RoomSchema.post('save', function (doc) {
  // Sync to Redis for fast access (will be implemented in redisService)
  // await redisService.setRoom(doc.code, doc);
});

export const RoomModel = model<IRoom>('Room', RoomSchema);