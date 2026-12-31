import { Response, Router } from 'express';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { paymentSheetService } from '../services/paymentSheetService';
import { seasonService } from '../services/seasons/seasonService';
import { HttpError } from '../utils/httpError';

export const paymentSheetRouter = Router();

const SHARE_CODE_PATTERN = /^[A-Za-z0-9]{16,64}$/;

// Link public ai có cũng xem được, nên chặn đoán mã bằng giới hạn lượt đọc theo IP.
const publicReadLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 60,
  message: 'Thử lại sau để xem bảng chia sẻ',
  keyPrefix: 'payment-sheet-read:',
});

const writeLimiter = createRateLimiter({
  windowMs: 600_000,
  limit: 20,
  message: 'Bạn tạo bảng chia sẻ quá nhanh, thử lại sau',
  keyPrefix: 'payment-sheet-write:',
});

// Ai vào xem cũng gọi được một lần để lấy tên của chính mình, nên chặn đoán mã bằng limiter riêng.
const whoamiLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 60,
  message: 'Thử lại sau để xác nhận dòng của bạn',
  keyPrefix: 'payment-sheet-whoami:',
});

// Kho link giờ là của chung nên có người lướt tìm liên tục; chặn script dò cả bảng theo IP.
const listLimiter = createRateLimiter({
  windowMs: 60_000,
  limit: 60,
  message: 'Bạn lướt kho link nhanh quá, thử lại sau',
  keyPrefix: 'payment-sheet-list:',
});

const sendError = (res: Response, err: any) => {
  const status = err instanceof HttpError ? err.statusCode : 400;
  if (status >= 500) console.error('Lỗi API bảng chia tiền:', err);
  return res.status(status).json({ error: err?.message || 'Không xử lý được bảng chia tiền' });
};

const readShareCode = (raw: unknown): string | null => {
  const code = String(raw ?? '').trim();
  return SHARE_CODE_PATTERN.test(code) ? code.toUpperCase() : null;
};

paymentSheetRouter.get('/me', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    return res.json({ sheets: await paymentSheetService.listMine(user.id) });
  } catch (err) {
    return sendError(res, err);
  }
});

// Kho link chung của mọi người dùng: tìm theo mã trận/tiêu đề/ngày, `scope=mine` để lọc về bảng của mình.
paymentSheetRouter.get('/', requireAuth, listLimiter, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const scope = await seasonService.resolveScope(req.query.season);
    const result = await paymentSheetService.list(user.id, {
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.q ?? req.query.search,
    }, {
      ownerOnly: String(req.query.scope ?? '') === 'mine',
      withOwnerNames: true,
      range: scope.range,
    });
    res.set('Cache-Control', 'no-store');
    return res.json({ ...result, season: scope.season, seasonAll: scope.season === null });
  } catch (err) {
    return sendError(res, err);
  }
});

paymentSheetRouter.post('/', requireAuth, writeLimiter, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const result = await paymentSheetService.create(user.id, req.body ?? {});
    return res.status(result.reused ? 200 : 201).json(result);
  } catch (err) {
    return sendError(res, err);
  }
});

paymentSheetRouter.put('/:shareCode', requireAuth, writeLimiter, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    const sheet = await paymentSheetService.update(shareCode, { id: user.id }, req.body ?? {});
    return res.json({ sheet });
  } catch (err) {
    return sendError(res, err);
  }
});

paymentSheetRouter.post('/:shareCode/rotate', requireAuth, writeLimiter, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    const sheet = await paymentSheetService.rotate(shareCode, { id: user.id });
    return res.json({ sheet });
  } catch (err) {
    return sendError(res, err);
  }
});

paymentSheetRouter.delete('/:shareCode', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    await paymentSheetService.remove(shareCode, { id: user.id });
    return res.json({ success: true });
  } catch (err) {
    return sendError(res, err);
  }
});

// Những dòng là của người đang xem: server đối chiếu id trong trận, client không nhận id nào.
paymentSheetRouter.post('/:shareCode/whoami', requireAuth, whoamiLimiter, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    const names = await paymentSheetService.whoami(shareCode, {
      id: user.id,
      displayName: user.displayName,
    });
    res.set('Cache-Control', 'no-store');
    return res.json({ names });
  } catch (err) {
    return sendError(res, err);
  }
});

// Đọc công khai theo mã: không cần đăng nhập, chỉ trả dữ liệu hiển thị.
paymentSheetRouter.get('/:shareCode', publicReadLimiter, async (req, res) => {
  try {
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    const sheet = await paymentSheetService.getPublic(shareCode);
    if (!sheet) return res.status(404).json({ error: 'Bảng chia sẻ không tồn tại hoặc đã hết hạn' });
    res.set('Cache-Control', 'no-store');
    return res.json({ sheet });
  } catch (err) {
    return sendError(res, err);
  }
});
