import { Schema, Document } from 'mongoose';
import { PlayerStatus, PlayerCosmetics } from '@banpick/shared';
import { PlayerCosmeticsSchema } from './Cosmetics.schema';

export interface IPlayer extends Document {
  id: string;
  userId?: string;
  displayName: string;
  score: number;
  gameId?: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  isManual: boolean;
  status: PlayerStatus;
  isCaptain?: boolean;
  teamId?: string;
  teamColor?: string;
  pickedAt?: Date;
  socketId?: string;
}

export const PlayerSchema = new Schema<IPlayer>({
  id: { type: String, required: true },
  userId: { type: String, ref: 'User', index: true },
  displayName: { type: String, required: true, trim: true },
  score: { type: Number, min: 0, max: 30, required: true },
  gameId: { type: String },
  avatarUrl: { type: String },
  cosmetics: { type: PlayerCosmeticsSchema, default: undefined },
  isManual: { type: Boolean, default: false },
  status: { type: String, enum: ['IN_WAITING', 'IN_SPIN_RESULT', 'CAPTAIN', 'PICKED', 'BENCH'], required: true },
  isCaptain: { type: Boolean, default: false },
  teamId: { type: String },
  teamColor: { type: String },
  pickedAt: { type: Date },
  socketId: { type: String },
});