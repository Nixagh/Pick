import { Schema, model, Document, Types } from 'mongoose';

export type ProfileClaimStatus = 'UNCLAIMED' | 'CLAIMED' | 'MERGED';

export interface IPlayerProfile extends Document {
  canonicalName: string;
  displayName: string;
  aliases: string[];
  avatarUrl?: string;
  userId?: Types.ObjectId;
  claimStatus: ProfileClaimStatus;
  mergedInto?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const PlayerProfileSchema = new Schema<IPlayerProfile>(
  {
    canonicalName: { type: String, required: true, unique: true, trim: true },
    displayName: { type: String, required: true, trim: true },
    aliases: { type: [String], default: [] },
    avatarUrl: { type: String },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    claimStatus: {
      type: String,
      enum: ['UNCLAIMED', 'CLAIMED', 'MERGED'],
      default: 'UNCLAIMED',
      index: true,
    },
    mergedInto: { type: Schema.Types.ObjectId, ref: 'PlayerProfile' },
  },
  { timestamps: true }
);

PlayerProfileSchema.index({ aliases: 1 });
PlayerProfileSchema.index({ userId: 1 }, { sparse: true });

export const PlayerProfileModel = model<IPlayerProfile>('PlayerProfile', PlayerProfileSchema);
