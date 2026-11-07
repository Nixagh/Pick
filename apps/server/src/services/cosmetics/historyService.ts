import { Types } from 'mongoose';
import { CosmeticGachaPullModel } from '../../models/CosmeticGachaPull.model';
import { CosmeticTokenTransactionModel } from '../../models/CosmeticTokenTransaction.model';

const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 20;

const clampPaging = (pageInput: unknown, limitInput: unknown) => ({
  page: Math.max(1, Math.trunc(Number(pageInput) || 1)),
  limit: Math.min(MAX_LIMIT, Math.max(1, Math.trunc(Number(limitInput) || DEFAULT_LIMIT))),
});

const toMillis = (value: unknown): number => {
  const time = value ? new Date(value as string | number | Date).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
};

/** Lịch sử token và lượt quay của chính người dùng; chỉ đọc, không ghi. */
export const cosmeticHistoryService = {
  async tokenHistory(userId: string, pageInput: unknown, limitInput: unknown) {
    const { page, limit } = clampPaging(pageInput, limitInput);
    if (!Types.ObjectId.isValid(userId)) {
      return { page, limit, total: 0, entries: [] };
    }

    const filter = { userId: new Types.ObjectId(userId) };
    const [total, rows] = await Promise.all([
      CosmeticTokenTransactionModel.countDocuments(filter),
      CosmeticTokenTransactionModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<any[]>(),
    ]);

    return {
      page,
      limit,
      total,
      entries: rows.map((row) => ({
        id: String(row._id),
        kind: String(row.kind),
        amount: Number(row.amount) || 0,
        roomCode: row.roomCode,
        note: row.note,
        itemIds: Array.isArray(row.itemIds) ? row.itemIds : [],
        createdAt: toMillis(row.createdAt),
      })),
    };
  },

  async gachaHistory(userId: string, pageInput: unknown, limitInput: unknown) {
    const { page, limit } = clampPaging(pageInput, limitInput);
    if (!Types.ObjectId.isValid(userId)) {
      return { page, limit, total: 0, entries: [] };
    }

    const filter = {
      userId: new Types.ObjectId(userId),
      status: 'COMPLETED' as const,
    };
    const [total, rows] = await Promise.all([
      CosmeticGachaPullModel.countDocuments(filter),
      CosmeticGachaPullModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<any[]>(),
    ]);

    return {
      page,
      limit,
      total,
      entries: rows.map((row) => ({
        id: String(row._id),
        count: Number(row.count) || 1,
        cost: Number(row.cost) || 0,
        tokensAfter: Number(row.tokensAfter) || 0,
        createdAt: toMillis(row.createdAt),
        results: (Array.isArray(row.results) ? row.results : []).map((result: any) => ({
          itemId: String(result?.itemId || ''),
          rarity: String(result?.rarity || 'COMMON'),
          category: String(result?.category || ''),
          isNew: result?.isNew === true,
          refund: Number(result?.refund) || 0,
        })),
      })),
    };
  },
};
