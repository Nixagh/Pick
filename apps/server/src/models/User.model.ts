import { Schema, model, Document } from 'mongoose';

export interface IUser extends Document {
  externalId?: string; // userId từ auth system
  displayName: string;
  score: number;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = new Schema<IUser>({
  externalId: { type: String, index: true, unique: true },
  displayName: { type: String, required: true, trim: true },
  score: { type: Number, min: 0, max: 30, default: 15 },
  avatarUrl: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Update timestamp hook
UserSchema.pre('save', async function () {
  this.updatedAt = new Date();
});

export const UserModel = model<IUser>('User', UserSchema);