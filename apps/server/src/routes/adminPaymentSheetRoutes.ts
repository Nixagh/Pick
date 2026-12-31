import { Response, Router } from 'express';
import { paymentSheetService } from '../services/paymentSheetService';
import { seasonService } from '../services/seasons/seasonService';
import { HttpError } from '../utils/httpError';

export const adminPaymentSheetRouter = Router();

const SHARE_CODE_PATTERN = /^[A-Za-z0-9]{16,64}$/;

const readShareCode = (raw: unknown): string | null => {
  const code = String(raw ?? '').trim();
  return SHARE_CODE_PATTERN.test(code) ? code.toUpperCase() : null;
};

const sendError = (res: Response, err: any) => {
  const status = err instanceof HttpError ? err.statusCode : 400;
  if (status >= 500) console.error('Lỗi API admin bảng chia tiền:', err);
  return res.status(status).json({ error: err?.message || 'Không xử lý được bảng chia tiền' });
};

// Admin quản lý hộ: actor không phải chủ bảng nhưng isAdmin bật nên findForActor cho qua.
const ADMIN_ACTOR = { id: '', isAdmin: true };

adminPaymentSheetRouter.get('/', async (req, res) => {
  try {
    const scope = await seasonService.resolveScope(req.query.season);
    const result = await paymentSheetService.list(ADMIN_ACTOR.id, {
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search ?? req.query.q,
    }, { withOwnerNames: true, asAdmin: true, range: scope.range });
    res.set('Cache-Control', 'no-store');
    return res.json({ ...result, season: scope.season, seasonAll: scope.season === null });
  } catch (err) {
    return sendError(res, err);
  }
});

adminPaymentSheetRouter.put('/:shareCode', async (req, res) => {
  try {
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    const sheet = await paymentSheetService.update(shareCode, ADMIN_ACTOR, req.body ?? {});
    return res.json({ sheet });
  } catch (err) {
    return sendError(res, err);
  }
});

adminPaymentSheetRouter.post('/:shareCode/rotate', async (req, res) => {
  try {
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    const sheet = await paymentSheetService.rotate(shareCode, ADMIN_ACTOR);
    return res.json({ sheet });
  } catch (err) {
    return sendError(res, err);
  }
});

adminPaymentSheetRouter.delete('/:shareCode', async (req, res) => {
  try {
    const shareCode = readShareCode(req.params.shareCode);
    if (!shareCode) return res.status(400).json({ error: 'Mã chia sẻ không hợp lệ' });
    await paymentSheetService.remove(shareCode, ADMIN_ACTOR);
    return res.json({ success: true });
  } catch (err) {
    return sendError(res, err);
  }
});
