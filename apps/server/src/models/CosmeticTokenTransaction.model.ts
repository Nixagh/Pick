import { Schema, model, Document, Types } from 'mongoose';

export type CosmeticTokenKind =
  | 'REWARD_PARTICIPATION'
  | 'REWARD_WIN'
  | 'REWARD_BET_WIN'
  | 'GACHA_PULL'
  | 'GACHA_REFUND'
  | 'ADMIN_ADJUST';

export interface ICosmeticTokenTransaction extends Document {
  userId: Types.ObjectId;
  kind: CosmeticTokenKind;
  /** Số dương: cộng token; số âm: trừ token. */
  amount: number;
  roomCode?: string;
  requestId?: string;
  itemIds?: string[];
  note?: string;
  /** Chỉ reward mới có; unique sparse để chống cấp trùng. */
  dedupeKey?: string;
  createdAt: Date;
}

const CosmeticTokenTransactionSchema = new Schema<ICosmeticTokenTransaction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: {
      type: String,
      enum: [
        'REWARD_PARTICIPATION',
        'REWARD_WIN',
        'REWARD_BET_WIN',
        'GACHA_PULL',
        'GACHA_REFUND',
        'ADMIN_ADJUST',
      ],
      required: true,
    },
    amount: { type: Number, required: true },
    roomCode: { type: String, trim: true, uppercase: true },
    requestId: { type: String, trim: true, maxlength: 80 },
    itemIds: { type: [String], default: undefined },
    note: { type: String, trim: true, maxlength: 300 },
    dedupeKey: { type: String, trim: true, maxlength: 160 },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false },
);

CosmeticTokenTransactionSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });
CosmeticTokenTransactionSchema.index({ userId: 1, createdAt: -1 });

export const CosmeticTokenTransactionModel = model<ICosmeticTokenTransaction>(
  'CosmeticTokenTransaction',
  CosmeticTokenTransactionSchema,
);
