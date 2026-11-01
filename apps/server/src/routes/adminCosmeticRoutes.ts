import { Response, Router } from 'express';
import { AuthedRequest } from '../middleware/auth';
import {
  AdminAdjustTokensSchema,
  AdminGrantCosmeticSchema,
} from '../dtos/cosmetic';
import { validateDto, ValidationError } from '../dtos/validation';
import { cosmeticCatalogService } from '../services/cosmetics/catalogService';
import { cosmeticConfigService } from '../services/cosmetics/configService';
import { cosmeticInventoryService } from '../services/cosmetics/inventoryService';
import { HttpError } from '../utils/httpError';
import { UserRepository } from '../repositories/UserRepository';

export const adminCosmeticRouter = Router();
const userRepository = new UserRepository();
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const resolveAdminUserId = async (dto: {
  user?: string;
  userId?: string;
  username?: string;
}): Promise<string> => {
  const raw = (dto.user || dto.userId || dto.username || '').trim().replace(/^@/, '');
  if (!raw) throw new HttpError('Cần nhập User ID hoặc username', 400);
  if (OBJECT_ID_REGEX.test(raw)) return raw;
  const user = await userRepository.findByUsername(raw);
  if (!user) throw new HttpError('Không tìm thấy tài khoản với username này', 404);
  return user.id;
};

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
  if (status >= 500) console.error('Lỗi API admin ngoại trang:', err);
  return res.status(status).json({ error: message });
};

adminCosmeticRouter.get('/config', async (_req, res) => {
  try {
    return res.json({ config: await cosmeticConfigService.getConfig() });
  } catch (err) {
    return sendError(res, err);
  }
});

adminCosmeticRouter.patch('/config', async (req, res) => {
  try {
    const actor = (req as AuthedRequest).authUser?.id || 'admin';
    const config = await cosmeticConfigService.updateConfig(req.body, actor);
    return res.json({ success: true, config });
  } catch (err) {
    return sendError(res, err);
  }
});

adminCosmeticRouter.post('/grant', async (req, res) => {
  try {
    const dto = validateDto(AdminGrantCosmeticSchema, req.body);
    const userId = await resolveAdminUserId(dto);
    const created = await cosmeticInventoryService.grantItem(userId, dto.itemId, 'ADMIN');
    return res.json({ success: true, created });
  } catch (err) {
    return sendError(res, err);
  }
});

adminCosmeticRouter.post('/tokens', async (req, res) => {
  try {
    const dto = validateDto(AdminAdjustTokensSchema, req.body);
    const userId = await resolveAdminUserId(dto);
    const tokens = await cosmeticInventoryService.adjustTokens(userId, dto.amount, dto.note);
    return res.json({ success: true, tokens });
  } catch (err) {
    return sendError(res, err);
  }
});

adminCosmeticRouter.get('/', async (_req, res) => {
  try {
    return res.json({ items: await cosmeticCatalogService.listAdmin() });
  } catch (err) {
    return sendError(res, err);
  }
});

adminCosmeticRouter.post('/', async (req, res) => {
  try {
    const actor = (req as AuthedRequest).authUser?.id || 'admin';
    const item = await cosmeticCatalogService.create(req.body, actor);
    return res.status(201).json({ success: true, item });
  } catch (err) {
    return sendError(res, err);
  }
});

adminCosmeticRouter.patch('/:itemId', async (req, res) => {
  try {
    const item = await cosmeticCatalogService.update(String(req.params.itemId), req.body);
    return res.json({ success: true, item });
  } catch (err) {
    return sendError(res, err);
  }
});

adminCosmeticRouter.delete('/:itemId', async (req, res) => {
  try {
    await cosmeticCatalogService.remove(String(req.params.itemId));
    return res.json({ success: true });
  } catch (err) {
    return sendError(res, err);
  }
});
