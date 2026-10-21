import { Schema, model, Document } from 'mongoose';

export interface IClan extends Document {
  id: string;          // slug-like ID (e.g. "Goblin")
  name: string;
  description?: string;
  imageBase64?: string; // base64 encoded PNG/JPG stored in DB
  imageMimeType?: string; // e.g. "image/png"
  imageUrl?: string;   // external URL alternative
  order: number;       // display sort order
  createdAt: Date;
  updatedAt: Date;
}

export const ClanSchema = new Schema<IClan>({
  id: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  imageBase64: { type: String },
  imageMimeType: { type: String, default: 'image/png' },
  imageUrl: { type: String },
  order: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

ClanSchema.pre('save', function () {
  this.updatedAt = new Date();
});

export const ClanModel = model<IClan>('Clan', ClanSchema);
