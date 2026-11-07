import { Response, Router } from 'express';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { EquipCosmeticSchema, GachaPullSchema } from '../dtos/cosmetic';
import { validateDto, ValidationError } from '../dtos/validation';
import { cosmeticCatalogService } from '../services/cosmetics/catalogService';
import { cosmeticConfigService } from '../services/cosmetics/configService';
import { cosmeticInventoryService } from '../services/cosmetics/inventoryService';
import { cosmeticHistoryService } from '../services/cosmetics/historyService';
import { gachaService } from '../services/cosmetics/gachaService';
import { HttpError } from '../utils/httpError';

export const cosmeticRouter = Router();

const sendError = (res: Response, err: any) => {
  const status =
    err instanceof ValidationError
      ? 400
      : err instanceof HttpError
        ? err.statusCode
        : err?.name === 'MongoServerError' || err?.name === 'MongooseError'
          ? 500
          : 400;
  const message = err?.message || 'Không xử lý được yêu cầu ngoại trang';
  if (status >= 500) console.error('Lỗi API ngoại trang:', err);
  return res.status(status).json({ error: message });
};

cosmeticRouter.get('/catalog', async (_req, res) => {
  try {
    // Danh mục là dữ liệu công khai, chỉ đổi khi admin sửa món; tái xác minh bằng ETag do Express sinh.
    res.set('Cache-Control', 'public, max-age=15, must-revalidate');
    return res.json({ items: await cosmeticCatalogService.listPublic() });
  } catch (err) {
    return sendError(res, err);
  }
});

cosmeticRouter.get('/config', async (_req, res) => {
  try {
    return res.json({ config: await cosmeticConfigService.getConfig() });
  } catch (err) {
    return sendError(res, err);
  }
});

cosmeticRouter.get('/me', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    return res.json({ inventory: await cosmeticInventoryService.getInventory(user.id) });
  } catch (err) {
    return sendError(res, err);
  }
});

cosmeticRouter.get('/tokens/history', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    return res.json(
      await cosmeticHistoryService.tokenHistory(user.id, req.query.page, req.query.limit)
    );
  } catch (err) {
    return sendError(res, err);
  }
});

cosmeticRouter.get('/gacha/history', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    return res.json(
      await cosmeticHistoryService.gachaHistory(user.id, req.query.page, req.query.limit)
    );
  } catch (err) {
    return sendError(res, err);
  }
});

cosmeticRouter.post('/equip', requireAuth, async (req, res) => {
  try {
    const user = (req as AuthedRequest).authUser!;
    const dto = validateDto(EquipCosmeticSchema, req.body);
    const equipped = await cosmeticInventoryService.equip(user.id, dto.slot, dto.itemId);
    return res.json({ success: true, equipped });
  } catch (err) {
    return sendError(res, err);
  }
});

cosmeticRouter.post(
  '/gacha/pull',
  requireAuth,
  createRateLimiter({
    windowMs: 60_000,
    limit: 60,
    message: 'Bạn thao tác quá nhanh, vui lòng thử lại sau',
    keyPrefix: 'cosmetic-gacha:',
  }),
  async (req, res) => {
    try {
      const user = (req as AuthedRequest).authUser!;
      const dto = validateDto(GachaPullSchema, req.body);
      const result = await gachaService.pull(user.id, dto.count, dto.requestId);
      return res.json({ success: true, result });
    } catch (err) {
      return sendError(res, err);
    }
  },
);
