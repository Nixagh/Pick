import { randomInt } from 'crypto';
import {
  foldSheetName,
  sanitizePaymentSheetPayload,
  sanitizeSheetExceptionIds,
  PaymentSheetPayload,
  type SeasonRange,
} from '@banpick/shared';
import { IPaymentSheet, PaymentSheetModel } from '../models/PaymentSheet.model';
import { RoomModel } from '../models/Room.model';
import { UserModel } from '../models/User.model';
import { buildFinishedHistoryQuery } from '../repositories/RoomRepository';
import { escapeRegex } from '../utils/playerName';
import { HttpError } from '../utils/httpError';

/** Bảng chữ cái không có ký tự dễ nhầm (I/O/0/1) để đọc mã qua tin nhắn vẫn chính xác. */
const SHARE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SHARE_LENGTH = 24;
const MAX_SHEETS_PER_OWNER = 50;
const MAX_TITLE_LENGTH = 60;
const MAX_LIVE_DAYS = 365;

const makeShareCode = (): string =>
  Array.from(
    { length: SHARE_LENGTH },
    () => SHARE_ALPHABET.charAt(randomInt(SHARE_ALPHABET.length))
  ).join('');

const cleanTitle = (value: unknown): string => {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE_LENGTH);
  return text || 'Bảng chia tiền';
};

/** Bản đọc được: không _id, không ownerId — link public chỉ tiết lộ những gì cần hiển thị. */
export interface PaymentSheetView {
  shareCode: string;
  title: string;
  payload: PaymentSheetPayload;
  updatedAt: number;
  expiresAt: number | null;
}

/**
 * Gán lại id tài khoản cho dòng ngoại lệ theo đúng thứ tự đã lưu. Chỉ dùng cho bản trả
 * chủ sở hữu/đang chỉnh sửa; id không bao giờ đi qua `sanitizePaymentSheetPayload`.
 */
const withExceptionIds = (
  payload: PaymentSheetPayload,
  ids: (string | null)[] | undefined
): PaymentSheetPayload => {
  const rows = payload.exceptions ?? [];
  if (!rows.length || !ids?.some(Boolean)) return payload;
  return {
    ...payload,
    exceptions: rows.map((row, index) => (ids[index] ? { ...row, userId: ids[index] } : row)),
  };
};

const toView = (
  doc: IPaymentSheet,
  opts: { revealExceptionIds?: boolean } = {}
): PaymentSheetView => {
  const payload = sanitizePaymentSheetPayload(doc.payload);
  return {
    shareCode: doc.shareCode,
    title: doc.title,
    payload: opts.revealExceptionIds
      ? withExceptionIds(payload, doc.exceptionUserIds)
      : payload,
    updatedAt: doc.updatedAt?.getTime?.() ?? Date.now(),
    expiresAt: doc.expiresAt ? doc.expiresAt.getTime() : null,
  };
};

const isExpired = (doc: IPaymentSheet): boolean =>
  !!doc.expiresAt && doc.expiresAt.getTime() <= Date.now();

/** Mã trận viết hoa, cắt theo trần của Room.code để cột tìm không phình ra vô nghĩa. */
export const deriveRoomCode = (payload: PaymentSheetPayload): string | undefined => {
  const code = String(payload.roomCode ?? '').trim().toUpperCase();
  return code ? code.slice(0, 16) : undefined;
};

/**
 * "10/12/2026" (hoặc 2026-12-10) → đúng ngày, "12/2026" → cả tháng 12. Chuỗi đứng một mình như
 * "2026" hay "12" cố ý không nhận vì trùng với mã trận. Múi giờ máy chủ được chấp nhận ở đây:
 * danh sách chỉ để dò lại nhanh.
 */
export const parseDateQuery = (raw: string): { from: Date; to: Date } | null => {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return dayRange(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), false);
  const monthYear = /^(\d{1,2})\/(\d{4})$/.exec(text);
  if (monthYear) return dayRange(Number(monthYear[2]), Number(monthYear[1]) - 1, 1, true);
  const dayMonthYear = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(text);
  if (dayMonthYear) {
    const year = Number(dayMonthYear[3].length === 2 ? `20${dayMonthYear[3]}` : dayMonthYear[3]);
    return dayRange(year, Number(dayMonthYear[2]) - 1, Number(dayMonthYear[1]), false);
  }
  return null;
};

const dayRange = (year: number, month: number, day: number, wholeMonth: boolean): { from: Date; to: Date } | null => {
  if (!Number.isInteger(year) || year < 1970 || year > 2999 || month < 0 || month > 11 || day < 1 || day > 31) {
    return null;
  }
  const from = new Date(year, month, day);
  if (Number.isNaN(from.getTime()) || from.getMonth() !== month || from.getDate() !== day) return null;
  const to = wholeMonth ? new Date(year, month + 1, 1) : new Date(year, month, day + 1);
  return { from, to };
};

/** Lọc cho danh sách: khớp mã trận / tiêu đề, hoặc khớp ngày tạo khi chuỗi tìm ra ngày. */
export const buildSheetListFilter = (rawSearch?: string): Record<string, any> => {
  const search = String(rawSearch ?? '').trim();
  if (!search) return {};
  const pattern = { $regex: escapeRegex(search), $options: 'i' };
  const or: Record<string, any>[] = [{ title: pattern }, { roomCode: pattern }];
  const dates = parseDateQuery(search);
  if (dates) or.push({ createdAt: { $gte: dates.from, $lt: dates.to } });
  return { $or: or };
};

/**
 * Điều kiện lọc link chia tiền theo mùa: link gắn trận thuộc mùa nếu trận nằm trong
 * khoảng finishedAt của mùa; link không gắn trận (nhập tay) xếp theo ngày tạo.
 */
export const buildSheetSeasonFilter = (
  range: SeasonRange,
  seasonRoomCodes: string[],
): Record<string, any> => {
  const createdAt =
    range.end === Number.POSITIVE_INFINITY
      ? { $gte: new Date(range.start) }
      : { $gte: new Date(range.start), $lt: new Date(range.end) };
  return {
    $or: [
      { roomCode: { $in: seasonRoomCodes } },
      { roomCode: { $in: [null, undefined] }, createdAt },
    ],
  };
};

/** Một dòng trong kho link: siêu dữ liệu thôi, payload để mở từng bảng kẻo danh sách lộ tên & tiền. */
export interface SheetListItem {
  shareCode: string;
  title: string;
  roomCode: string | null;
  createdAt: number;
  updatedAt: number;
  viewCount: number;
  teams: number;
  exceptions: number;
  hasQr: boolean;
  isMine: boolean;
  canEdit: boolean;
  ownerName?: string;
}

export const toListItem = (
  doc: Pick<IPaymentSheet, 'shareCode' | 'ownerId' | 'title' | 'payload' | 'createdAt' | 'updatedAt' | 'viewCount'> & {
    roomCode?: string;
  },
  viewerId: string,
  ownerName?: string,
  // Actor admin không có id riêng nên phải bật cờ này, nếu không khối quản trị tưởng mình không sửa được.
  opts: { adminActor?: boolean } = {}
): SheetListItem => {
  const payload = sanitizePaymentSheetPayload(doc.payload);
  return {
    shareCode: doc.shareCode,
    title: doc.title,
    roomCode: doc.roomCode ?? deriveRoomCode(payload) ?? null,
    createdAt: doc.createdAt?.getTime?.() ?? 0,
    updatedAt: doc.updatedAt?.getTime?.() ?? 0,
    viewCount: doc.viewCount ?? 0,
    teams: payload.teams?.length ?? 0,
    exceptions: payload.exceptions?.length ?? 0,
    hasQr: !!payload.qr,
    isMine: doc.ownerId === viewerId,
    canEdit: opts.adminActor === true || doc.ownerId === viewerId,
    ...(ownerName ? { ownerName } : {}),
  };
};

const PAGE_LIMIT_MAX = 100;

export const clampListQuery = (raw: { page?: unknown; limit?: unknown }): { page: number; limit: number } => {
  const page = Math.max(1, Math.min(Number.parseInt(String(raw.page ?? '1'), 10) || 1, 10_000));
  const limit = Math.min(Math.max(Number.parseInt(String(raw.limit ?? '20'), 10) || 20, 1), PAGE_LIMIT_MAX);
  return { page, limit };
};

export interface SheetListResult {
  sheets: SheetListItem[];
  total: number;
  page: number;
  totalPages: number;
}

/** Người thao tác trên bảng: chủ sở hữu, hoặc admin được quyền sửa/xóa hộ (quyết định của user). */
export interface Actor {
  id: string;
  isAdmin?: boolean;
}

const findForActor = async (
  shareCode: string,
  actor: Actor,
  missingMessage: string
): Promise<IPaymentSheet> => {
  const doc = await PaymentSheetModel.findOne({ shareCode: shareCode.toUpperCase() });
  if (!doc) throw new HttpError(missingMessage, 404);
  if (doc.ownerId !== actor.id && !actor.isAdmin) {
    throw new HttpError('Chỉ chủ link hoặc admin sửa được bảng này', 403);
  }
  return doc;
};

/** Tên chủ bảng cho danh sách admin; tài khoản đã xóa thì để trống thay vì bỏ cả dòng. */
const ownerNamesOf = async (ownerIds: string[]): Promise<Map<string, string>> => {
  const ids = [...new Set(ownerIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const users = await UserModel.find({ _id: { $in: ids } })
    .select('_id displayName')
    .lean<{ _id: any; displayName: string }[]>();
  return new Map(users.map((user) => [String(user._id), user.displayName]));
};

export const paymentSheetService = {
  /**
   * Một trận đúng một link: nếu mã trận đã có bảng thì trả lại bảng cũ thay vì tạo mới.
   * `canEdit` chỉ bật cho chủ link — người khác bấm "Lưu & lấy link" là để lấy link chung.
   */
  async create(
    ownerId: string,
    input: { title?: unknown; payload?: unknown; expiresInDays?: unknown }
  ): Promise<{ sheet: PaymentSheetView; reused: boolean; canEdit: boolean }> {
    const payload = sanitizePaymentSheetPayload(input.payload);
    const roomCode = deriveRoomCode(payload);

    if (roomCode) {
      const existing = await PaymentSheetModel.findOne({ roomCode }).sort({ updatedAt: -1 });
      if (existing && !isExpired(existing)) {
        // Chủ bảng lưu lần nữa = cập nhật nội dung trên đúng link cũ, không tạo link thứ hai.
        if (existing.ownerId === ownerId) {
          existing.title = cleanTitle(input.title);
          existing.payload = payload;
          existing.roomCode = roomCode;
          const ids = sanitizeSheetExceptionIds(
            (input.payload as { exceptions?: unknown })?.exceptions
          );
          existing.exceptionUserIds = ids.some(Boolean) ? ids : undefined;
          await existing.save();
          return { sheet: toView(existing, { revealExceptionIds: true }), reused: true, canEdit: true };
        }
        // Link của người khác: chỉ trả bản công khai, id ngoại lệ không rời khỏi chủ bảng.
        return { sheet: toView(existing), reused: true, canEdit: false };
      }
    }

    const owned = await PaymentSheetModel.countDocuments({ ownerId });
    if (owned >= MAX_SHEETS_PER_OWNER) {
      throw new HttpError(`Mỗi tài khoản lưu tối đa ${MAX_SHEETS_PER_OWNER} bảng chia sẻ`, 400);
    }

    // Tách id TRƯỚC khi sanitize vì payload công khai không được chứa id.
    const exceptionUserIds = sanitizeSheetExceptionIds(
      (input.payload as { exceptions?: unknown })?.exceptions
    );
    const title = cleanTitle(input.title);
    const days = Number(input.expiresInDays);
    const expiresAt =
      Number.isFinite(days) && days >= 1 && days <= MAX_LIVE_DAYS
        ? new Date(Date.now() + days * 86_400_000)
        : undefined;

    // Trùng mã là hiếm (32^24) nhưng vẫn retry để không bao giờ trả về lỗi unique cho admin.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const doc = await PaymentSheetModel.create({
          shareCode: makeShareCode(),
          ownerId,
          title,
          payload,
          ...(roomCode ? { roomCode } : {}),
          ...(exceptionUserIds.some(Boolean) ? { exceptionUserIds } : {}),
          ...(expiresAt ? { expiresAt } : {}),
        });
        return { sheet: toView(doc, { revealExceptionIds: true }), reused: false, canEdit: true };
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
      }
    }
    throw new HttpError('Không tạo được mã chia sẻ, thử lại sau', 500);
  },

  /**
   * Kho link chia sẻ. Danh sách của người chơi chỉ có bảng của chính họ (`ownerOnly`), còn admin
   * thấy **mọi bảng public** theo quyết định của user. Mỗi dòng chỉ mang siêu dữ liệu vì payload
   * chứa tên và tiền của cả bàn.
   */
  async list(
    viewerId: string,
    query: { page?: unknown; limit?: unknown; search?: unknown },
    opts: {
      withOwnerNames?: boolean;
      ownerOnly?: boolean;
      asAdmin?: boolean;
      /** `null` = toàn thời gian; bỏ trống cũng như toàn thời gian. */
      range?: SeasonRange | null;
    } = {}
  ): Promise<SheetListResult> {
    const { page, limit } = clampListQuery(query);
    const filter = buildSheetListFilter(String(query.search ?? ''));
    // Link vĩnh viễn nên expiresAt thường không tồn tại; ba nhánh dưới giữ dữ liệu cũ có hạn.
    const live = {
      $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    };
    const and: Record<string, any>[] = [live];
    if (opts.ownerOnly) and.push({ ownerId: viewerId });
    if (Object.keys(filter).length) and.push(filter);
    if (opts.range) {
      const seasonCodes = ((await RoomModel.distinct(
        'code',
        buildFinishedHistoryQuery(opts.range),
      )) as string[]).map((code) => String(code || '').toUpperCase());
      and.push(buildSheetSeasonFilter(opts.range, seasonCodes));
    }
    const match = and.length === 1 ? and[0] : { $and: and };

    const [total, docs] = await Promise.all([
      PaymentSheetModel.countDocuments(match),
      PaymentSheetModel.find(match)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<IPaymentSheet[]>(),
    ]);

    const names = opts.withOwnerNames ? await ownerNamesOf(docs.map((doc) => doc.ownerId)) : null;
    const totalPages = Math.ceil(total / limit) || 1;
    return {
      sheets: docs.map((doc) =>
        toListItem(doc, viewerId, names?.get(String(doc.ownerId)) ?? undefined, { adminActor: opts.asAdmin })
      ),
      total,
      page,
      totalPages,
    };
  },

  async listMine(ownerId: string): Promise<PaymentSheetView[]> {
    const docs = await PaymentSheetModel.find({ ownerId }).sort({ updatedAt: -1 }).limit(100).lean();
    return (docs as IPaymentSheet[])
      .filter((doc) => !isExpired(doc))
      .map((doc) => toView(doc, { revealExceptionIds: true }));
  },

  /** Route công khai: chủ sở hữu không cần đăng nhập, dữ liệu trả về đã bỏ mọi field nội bộ. */
  async getPublic(shareCode: string): Promise<PaymentSheetView | null> {
    const doc = await PaymentSheetModel.findOne({ shareCode: shareCode.toUpperCase() });
    if (!doc || isExpired(doc)) return null;
    // Đếm lượt xem chỉ để admin biết link còn sống; không chặn đọc khi ghi thất bại.
    PaymentSheetModel.updateOne({ _id: doc._id }, { $inc: { viewCount: 1 } }).catch(() => {});
    return toView(doc);
  },

  async update(
    shareCode: string,
    actor: Actor,
    input: { title?: unknown; payload?: unknown }
  ): Promise<PaymentSheetView> {
    const doc = await findForActor(shareCode, actor, 'Không tìm thấy bảng chia sẻ của bạn');
    if (input.title !== undefined) doc.title = cleanTitle(input.title);
    if (input.payload !== undefined) {
      doc.payload = sanitizePaymentSheetPayload(input.payload);
      doc.roomCode = deriveRoomCode(doc.payload);
      const exceptionUserIds = sanitizeSheetExceptionIds(
        (input.payload as { exceptions?: unknown })?.exceptions
      );
      if (exceptionUserIds.some(Boolean)) doc.exceptionUserIds = exceptionUserIds;
      else doc.exceptionUserIds = undefined;
    }
    await doc.save();
    return toView(doc, { revealExceptionIds: true });
  },

  /** Thu hồi link cũ bằng cách đổi mã: ai giữ link cũ sẽ mất quyền xem ngay. */
  async rotate(shareCode: string, actor: Actor): Promise<PaymentSheetView> {
    const doc = await findForActor(shareCode, actor, 'Không tìm thấy bảng chia sẻ của bạn');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        doc.shareCode = makeShareCode();
        await doc.save();
        return toView(doc, { revealExceptionIds: true });
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
      }
    }
    throw new HttpError('Không đổi được mã chia sẻ, thử lại sau', 500);
  },

  async remove(shareCode: string, actor: Actor): Promise<void> {
    const doc = await findForActor(shareCode, actor, 'Không tìm thấy bảng chia sẻ của bạn');
    await PaymentSheetModel.deleteOne({ _id: doc._id });
  },

  /**
   * Những tên mà hệ thống chắc chắn là của người đang xem (đã bỏ dấu). Ghép từ id tài khoản
   * trong trận và id dòng ngoại lệ đã lưu, nên vẫn đúng khi hai người trùng tên hoặc trái dấu.
   * Route public không được lộ id, vì vậy client chỉ nhận về chuỗi tên để làm sáng dòng.
   */
  async whoami(
    shareCode: string,
    viewer: { id: string; displayName?: string }
  ): Promise<string[]> {
    const doc = await PaymentSheetModel.findOne({ shareCode: shareCode.toUpperCase() });
    if (!doc || isExpired(doc)) throw new HttpError('Không tìm thấy bảng chia sẻ', 404);
    const payload = sanitizePaymentSheetPayload(doc.payload);
    const keys = new Set<string>();
    const add = (value: string): void => {
      const folded = foldSheetName(value);
      if (folded) keys.add(folded);
    };

    const ids = doc.exceptionUserIds ?? [];
    for (const [index, row] of (payload.exceptions ?? []).entries()) {
      if (ids[index] === viewer.id) add(row.displayName);
    }

    const roomCode = String(payload.roomCode ?? '').trim().toUpperCase();
    if (roomCode) {
      const room = (await RoomModel.findOne({ code: roomCode })
        .select('players bets matchSummary')
        .lean()) as any;
      // PlayerId nối tiếp vì snapshot xếp hạng có thể thiếu userId của tài khoản bị xóa.
      const myPlayerIds = new Set<string>(
        (Array.isArray(room?.players) ? room.players : [])
          .filter((player: any) => String(player?.userId ?? '') === viewer.id)
          .map((player: any) => String(player?.id ?? ''))
      );
      for (const entry of readList(room?.matchSummary?.ranking?.playerResults)) {
        if (String(entry?.userId ?? '') === viewer.id || myPlayerIds.has(String(entry?.playerId ?? ''))) {
          add(String(entry?.displayName ?? ''));
        }
      }
      for (const bet of readList(room?.bets)) {
        if (String(bet?.userId ?? '') === viewer.id || myPlayerIds.has(String(bet?.playerId ?? ''))) {
          add(String(bet?.displayName ?? ''));
        }
      }
    }

    add(viewer.displayName ?? '');
    return [...keys];
  },
};

const readList = (value: unknown): any[] => (Array.isArray(value) ? value : []);
