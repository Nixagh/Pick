import { Schema, Types } from 'mongoose';
import type { PlayerCosmetics } from '@banpick/shared';
import { PlayerCosmeticsSchema } from './Cosmetics.schema';

export interface ICaptain {
  playerId: Types.ObjectId | string;
  displayName: string;
  teamIndex: number;
  score: number;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  teamId?: string;
}

export const CaptainSchema = new Schema<ICaptain>({
  playerId: { type: Schema.Types.Mixed, required: true },
  displayName: { type: String, required: true },
  teamIndex: { type: Number, required: true },
  score: { type: Number, required: true },
  avatarUrl: { type: String },
  cosmetics: { type: PlayerCosmeticsSchema, default: undefined },
  teamId: { type: String },
});