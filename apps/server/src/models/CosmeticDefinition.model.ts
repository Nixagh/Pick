import { Schema, model, Document } from 'mongoose';
import type { CosmeticCategory, CosmeticRarity } from '@banpick/shared';

export interface ICosmeticDefinition extends Document {
  itemId: string;
  name: string;
  category: CosmeticCategory;
  rarity: CosmeticRarity;
  styleKey?: string;
  assetUrl?: string;
  active: boolean;
  sortOrder: number;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const CosmeticDefinitionSchema = new Schema<ICosmeticDefinition>(
  {
    itemId: { type: String, required: true, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    category: {
      type: String,
      enum: ['FRAME', 'ACCESSORY', 'NAMEPLATE', 'NAME_COLOR', 'NAME_FONT'],
      required: true,
    },
    rarity: {
      type: String,
      enum: ['COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'],
      required: true,
      default: 'COMMON',
    },
    styleKey: { type: String, trim: true, maxlength: 60 },
    assetUrl: { type: String, trim: true, maxlength: 300 },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0, min: 0, max: 100000 },
    createdBy: { type: String },
  },
  { timestamps: true, versionKey: false },
);

CosmeticDefinitionSchema.index({ itemId: 1 }, { unique: true });
CosmeticDefinitionSchema.index({ active: 1, category: 1, sortOrder: 1, rarity: 1 });

export const CosmeticDefinitionModel = model<ICosmeticDefinition>(
  'CosmeticDefinition',
  CosmeticDefinitionSchema,
);
