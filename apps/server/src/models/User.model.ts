import { Schema, model, Document } from 'mongoose';

export interface IManualRanking {
  wins: number;
  losses: number;
  draws: number;
  points: number[];
  updatedAt: Date;
}

export interface IUser extends Document {
  username?: string;
  passwordHash?: string;
  role: 'PLAYER' | 'ADMIN';
  displayName: string;
  score: number;
  avatarUrl?: string;
  gameId?: string;
  manualRanking?: IManualRanking;
  createdAt: Date;
  updatedAt: Date;
}

const ManualRankingSchema = new Schema<IManualRanking>(
  {
    wins: { type: Number, default: 0, min: 0 },
    losses: { type: Number, default: 0, min: 0 },
    draws: { type: Number, default: 0, min: 0 },
    points: { type: [Number], default: [] },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

export const UserSchema = new Schema<IUser>({
  username: { type: String, unique: true, sparse: true, trim: true, lowercase: true },
  passwordHash: { type: String },
  role: { type: String, enum: ['PLAYER', 'ADMIN'], default: 'PLAYER' },
  displayName: { type: String, required: true, trim: true },
  score: { type: Number, min: 0, max: 30, default: 15 },
  avatarUrl: { type: String },
  // GameId dùng để đồng bộ thứ hạng từ lịch sử trận; unique sparse để tài khoản cũ không có vẫn hợp lệ.
  gameId: { type: String, unique: true, sparse: true, trim: true, uppercase: true },
  // Điểm xếp hạng nhập tay để tạo dữ liệu ban đầu; trận thật sau này sẽ dần thay thế.
  manualRanking: { type: ManualRankingSchema },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Update timestamp hook
UserSchema.pre('save', async function () {
  this.updatedAt = new Date();
});

export const UserModel = model<IUser>('User', UserSchema);