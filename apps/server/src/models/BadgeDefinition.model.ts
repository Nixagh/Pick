import { Schema, model, Document } from 'mongoose';
import type {
  BadgeAwardMode,
  BadgeIconType,
  BadgeRarity,
  BadgeRule,
  BadgeTieBreak,
  BadgeTiePolicy,
  BadgeTracking,
} from '@banpick/shared';

export interface IBadgeDefinition extends Document {
  code: string;
  name: string;
  description: string;
  iconType: BadgeIconType;
  iconValue: string;
  color: string;
  rarity: BadgeRarity;
  awardMode: BadgeAwardMode;
  tracking: BadgeTracking;
  rule: BadgeRule | null;
  grantLimit: number | null;
  tiePolicy: BadgeTiePolicy;
  tieBreak: BadgeTieBreak;
  active: boolean;
  sortOrder: number;
  seasonId: string;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const BadgeDefinitionSchema = new Schema<IBadgeDefinition>(
  {
    code: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, default: '', trim: true, maxlength: 200 },
    iconType: {
      type: String,
      enum: ['GLYPH', 'EMOJI', 'IMAGE'],
      required: true,
      default: 'GLYPH',
    },
    iconValue: { type: String, required: true, trim: true, maxlength: 300 },
    color: { type: String, required: true, trim: true, default: '#f59e0b' },
    rarity: {
      type: String,
      enum: ['COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC', 'UNIQUE'],
      required: true,
      default: 'COMMON',
    },
    awardMode: {
      type: String,
      enum: ['AUTO', 'MANUAL', 'BOTH'],
      required: true,
      default: 'AUTO',
    },
    tracking: {
      type: String,
      enum: ['PERMANENT', 'LIVE'],
      default: 'PERMANENT',
    },
    rule: { type: Schema.Types.Mixed, default: null },
    grantLimit: { type: Number, default: null, min: 1, max: 1000 },
    tiePolicy: { type: String, enum: ['ALL_TIED', 'CUT_AT_N'], default: 'ALL_TIED' },
    tieBreak: { type: String, enum: ['DISPLAY_NAME', 'USER_ID'], default: 'DISPLAY_NAME' },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0, min: 0, max: 10000 },
    seasonId: { type: String, default: 'ALL', trim: true },
    createdBy: { type: String },
  },
  { timestamps: true, versionKey: false },
);

BadgeDefinitionSchema.index({ code: 1 }, { unique: true });
BadgeDefinitionSchema.index({ active: 1, sortOrder: 1 });

export const BadgeDefinitionModel = model<IBadgeDefinition>(
  'BadgeDefinition',
  BadgeDefinitionSchema,
);
