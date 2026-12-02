import { Schema, model, Document } from 'mongoose';

export interface IRoomPreset extends Document {
  name: string;
  description?: string;
  order: number;
  config: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const RoomPresetSchema = new Schema<IRoomPreset>(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    description: { type: String, trim: true, maxlength: 120 },
    order: { type: Number, default: 0 },
    // Whitelist được validate ở DTO/service trước khi ghi; lưu Mixed để giữ đúng các field host.
    config: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

RoomPresetSchema.index({ order: 1, createdAt: 1 });

export const RoomPresetModel = model<IRoomPreset>('RoomPreset', RoomPresetSchema);
