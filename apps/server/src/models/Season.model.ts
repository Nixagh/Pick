import { Schema, model, Document } from 'mongoose';

export interface ISeason extends Document {
  key: string;
  name: string;
  startedAt: number;
  endedAt?: number;
  auto: boolean;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SeasonSchema = new Schema<ISeason>(
  {
    key: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    startedAt: { type: Number, required: true },
    endedAt: { type: Number, default: undefined },
    auto: { type: Boolean, default: true },
    createdBy: { type: String, default: undefined },
  },
  { timestamps: true, versionKey: false },
);

SeasonSchema.index({ startedAt: 1 });

export const SeasonModel = model<ISeason>('Season', SeasonSchema);
