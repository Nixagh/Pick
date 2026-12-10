import { Schema, model, Document } from 'mongoose';
import type { PaymentSheetPayload } from '@banpick/shared';

export interface IPaymentSheet extends Document {
  shareCode: string;
  ownerId: string;
  title: string;
  payload: PaymentSheetPayload;
  /** Mã trận viết hoa, suy từ payload lúc ghi — cột riêng để tìm và chặn trùng link. */
  roomCode?: string;
  /** Id tài khoản của từng dòng ngoại lệ, cùng thứ tự `payload.exceptions`; không bao giờ trả ra công khai. */
  exceptionUserIds?: (string | null)[];
  expiresAt?: Date;
  viewCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSheetSchema = new Schema<IPaymentSheet>(
  {
    // Mã chia sẻ dài đủ để không đoán được bằng brute force qua route công khai.
    shareCode: { type: String, required: true, unique: true },
    ownerId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 60 },
    // Cấu trúc đã whitelist ở sanitizePaymentSheetPayload; Mixed để thêm cột hiển thị không cần migration.
    payload: { type: Schema.Types.Mixed, required: true },
    // Mảng id thẳng hàng payload.exceptions — Mixed loại field lạ nên phải lưu ở cột riêng.
    exceptionUserIds: { type: [String], default: undefined },
    // KHÔNG bật unique: dữ liệu cũ đã có trận nhiều link nên index sẽ fail khi tạo, và ràng buộc
    // 1-link-mỗi-trận chỉ áp cho link tạo mới (enforce ở tầng service).
    roomCode: { type: String, default: undefined, index: true },
    expiresAt: { type: Date, default: undefined },
    viewCount: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false }
);

export const PaymentSheetModel = model<IPaymentSheet>('PaymentSheet', PaymentSheetSchema);
