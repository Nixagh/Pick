import { Schema, model, Document, Types } from 'mongoose';

export interface IUser extends Document {
  externalId?: string; // userId từ auth system
  username?: string;
  passwordHash?: string;
  role: 'PLAYER' | 'ADMIN';
  profileId?: Types.ObjectId;
  displayName: string;
  score: number;
  avatarUrl?: string;
  legacyLinked?: boolean;
  legacyProfileName?: string;
  legacyLinkedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = new Schema<IUser>({
  externalId: { type: String, index: true, unique: true },
  username: { type: String, unique: true, sparse: true, trim: true, lowercase: true },
  passwordHash: { type: String },
  role: { type: String, enum: ['PLAYER', 'ADMIN'], default: 'PLAYER' },
  profileId: { type: Schema.Types.ObjectId, ref: 'PlayerProfile' },
  displayName: { type: String, required: true, trim: true },
  score: { type: Number, min: 0, max: 30, default: 15 },
  avatarUrl: { type: String },
  // Đánh dấu tài khoản đã dùng lượt liên kết hồ sơ khách cũ (chỉ 1 lần, admin có thể mở lại)
  legacyLinked: { type: Boolean, default: false },
  legacyProfileName: { type: String },
  legacyLinkedAt: { type: Date },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

UserSchema.index({ profileId: 1 }, { sparse: true });

// Update timestamp hook
UserSchema.pre('save', async function () {
  this.updatedAt = new Date();
});

export const UserModel = model<IUser>('User', UserSchema);