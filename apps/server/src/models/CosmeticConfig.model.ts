import { Schema, model, Document } from 'mongoose';
import type { CosmeticConfig } from '@banpick/shared';

export const COSMETIC_CONFIG_KEY = 'default';

export interface ICosmeticConfigDoc extends Document {
  key: string;
  config: CosmeticConfig;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const CosmeticConfigSchema = new Schema<ICosmeticConfigDoc>(
  {
    key: { type: String, required: true, unique: true, default: COSMETIC_CONFIG_KEY },
    config: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: String },
  },
  { timestamps: true, versionKey: false },
);

export const CosmeticConfigModel = model<ICosmeticConfigDoc>(
  'CosmeticConfig',
  CosmeticConfigSchema,
);
