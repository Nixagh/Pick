import { Schema, model, Document, Types } from 'mongoose';

export type CosmeticOwnershipSource = 'GACHA' | 'ADMIN' | 'DEFAULT';

export interface ICosmeticOwnership extends Document {
  userId: Types.ObjectId;
  itemId: string;
  source: CosmeticOwnershipSource;
  obtainedAt: Date;
}

const CosmeticOwnershipSchema = new Schema<ICosmeticOwnership>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    itemId: { type: String, required: true, trim: true, maxlength: 60 },
    source: { type: String, enum: ['GACHA', 'ADMIN', 'DEFAULT'], default: 'GACHA' },
    obtainedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

CosmeticOwnershipSchema.index({ userId: 1, itemId: 1 }, { unique: true });

export const CosmeticOwnershipModel = model<ICosmeticOwnership>(
  'CosmeticOwnership',
  CosmeticOwnershipSchema,
);
