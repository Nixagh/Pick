import { Schema, model, Document, Types } from 'mongoose';

export interface IGachaPullResultRecord {
  itemId: string;
  rarity: string;
  category: string;
  isNew: boolean;
  refund: number;
}

export interface ICosmeticGachaPull extends Document {
  requestId: string;
  userId: Types.ObjectId;
  count: number;
  cost: number;
  results: IGachaPullResultRecord[];
  status: 'COMPLETED' | 'FAILED';
  tokensAfter: number;
  createdAt: Date;
}

const CosmeticGachaPullSchema = new Schema<ICosmeticGachaPull>(
  {
    requestId: { type: String, required: true, trim: true, maxlength: 80 },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    count: { type: Number, required: true, min: 1, max: 10 },
    cost: { type: Number, required: true, min: 0 },
    results: { type: [{ type: Schema.Types.Mixed }], default: [] },
    status: { type: String, enum: ['COMPLETED', 'FAILED'], default: 'COMPLETED' },
    tokensAfter: { type: Number, required: true, min: 0 },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false },
);

CosmeticGachaPullSchema.index({ requestId: 1 }, { unique: true });

export const CosmeticGachaPullModel = model<ICosmeticGachaPull>(
  'CosmeticGachaPull',
  CosmeticGachaPullSchema,
);
