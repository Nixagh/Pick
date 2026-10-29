import { Schema, model, Document } from 'mongoose';
import type { BadgeAwardSource } from '@banpick/shared';

export interface IBadgeAward extends Document {
  badgeCode: string;
  userId: string;
  seasonId: string;
  source: BadgeAwardSource;
  metricValue?: number;
  note?: string;
  awardedAt: Date;
  awardedBy?: string;
  revokedAt?: Date | null;
  revokedBy?: string;
  revokeReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const BadgeAwardSchema = new Schema<IBadgeAward>(
  {
    badgeCode: { type: String, required: true, trim: true, uppercase: true },
    userId: { type: String, required: true, trim: true },
    seasonId: { type: String, required: true, default: 'ALL', trim: true },
    source: { type: String, enum: ['AUTO', 'MANUAL'], required: true },
    metricValue: { type: Number },
    note: { type: String, maxlength: 300 },
    awardedAt: { type: Date, required: true, default: Date.now },
    awardedBy: { type: String },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: String },
    revokeReason: { type: String, maxlength: 300 },
  },
  { timestamps: true, versionKey: false },
);

BadgeAwardSchema.index({ badgeCode: 1, userId: 1, seasonId: 1 }, { unique: true });
BadgeAwardSchema.index({ userId: 1, revokedAt: 1 });
BadgeAwardSchema.index({ badgeCode: 1, awardedAt: -1 });

export const BadgeAwardModel = model<IBadgeAward>('BadgeAward', BadgeAwardSchema);
