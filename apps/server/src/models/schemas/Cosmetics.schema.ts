import { Schema } from 'mongoose';
import type { PlayerCosmetics } from '@banpick/shared';

export const PlayerCosmeticsSchema = new Schema<PlayerCosmetics>(
  {
    frameId: { type: String },
    accessoryId: { type: String },
    nameplateId: { type: String },
    nameColorId: { type: String },
    nameFontId: { type: String },
  },
  { _id: false },
);
