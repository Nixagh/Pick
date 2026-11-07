import express, { Response, Router } from 'express';
import { config } from '../config';
import {
  CreateBadgeSchema,
  GrantBadgeSchema,
  PreviewBadgeRuleSchema,
  RecalculateBadgeSchema,
  UpdateBadgeSchema,
} from '../dtos/badge';
import { validateDto, ValidationError } from '../dtos/validation';
import { badgeService } from '../services/badges/badgeService';
import { HttpError } from '../utils/httpError';

export const adminBadgeRouter = Router();

const sendError = (res: Response, err: any) => {
  const tooLarge = err?.type === 'entity.too.large';
  const status = tooLarge
    ? 413
    : err instanceof ValidationError
      ? 400
      : err instanceof HttpError
        ? err.statusCode
        : 500;
  const message =
    tooLarge
      ? 'Ảnh huy hiệu vượt quá giới hạn cho phép'
      : err?.message || 'Không xử lý được yêu cầu huy hiệu';
  if (status >= 500) console.error('Lỗi API huy hiệu:', err);
  return res.status(status).json({ error: message });
};

adminBadgeRouter.get('/', async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(
      Math.max(Number.parseInt(String(req.query.limit ?? '10'), 10) || 10, 1),
      100,
    );
    return res.json(await badgeService.listDefinitions(page, limit));
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.post('/', async (req, res) => {
  try {
    const dto = validateDto(CreateBadgeSchema, req.body);
    const badge = await badgeService.createDefinition(dto);
    return res.status(201).json({ success: true, badge });
  } catch (err) {
    return sendError(res, err);
  }
});

const previewRuleHits = new Map<string, number[]>();

const allowPreviewRule = (key: string, limit = 20): boolean => {
  const now = Date.now();
  const hits = (previewRuleHits.get(key) || []).filter((at) => at > now - 60_000);
  if (hits.length >= limit) {
    previewRuleHits.set(key, hits);
    return false;
  }
  hits.push(now);
  previewRuleHits.set(key, hits);
  return true;
};

adminBadgeRouter.post('/preview-rule', async (req, res) => {
  try {
    const actor = String((req as any).authUser?.id || req.ip || 'admin');
    if (!allowPreviewRule(`preview-rule:${actor}`)) {
      return res.status(429).json({ error: 'Quá nhiều lần xem trước, thử lại sau ít phút' });
    }
    const dto = validateDto(PreviewBadgeRuleSchema, req.body ?? {});
    const result = await badgeService.previewRule(dto);
    return res.json({
      total: result.total,
      evaluatedAt: result.evaluatedAt,
      candidates: result.candidates.slice(0, 50),
    });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.post(
  '/icon',
  express.raw({ type: () => true, limit: config.badgeMaxFileBytes }),
  async (req, res) => {
    try {
      const result = await badgeService.uploadIcon({
        data: req.body,
        mimeType: req.header('content-type'),
      });
      return res.status(201).json({ success: true, ...result });
    } catch (err) {
      return sendError(res, err);
    }
  },
);

adminBadgeRouter.get('/:id', async (req, res) => {
  try {
    return res.json({ badge: await badgeService.getDefinition(String(req.params.id)) });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.patch('/:id', async (req, res) => {
  try {
    const dto = validateDto(UpdateBadgeSchema, req.body);
    const badge = await badgeService.updateDefinition(String(req.params.id), dto);
    return res.json({ success: true, badge });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.delete('/:id', async (req, res) => {
  try {
    await badgeService.deleteDefinition(String(req.params.id));
    return res.json({ success: true });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.get('/:id/preview', async (req, res) => {
  try {
    return res.json({ preview: await badgeService.preview(String(req.params.id)) });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.post('/:id/recalculate', async (req, res) => {
  try {
    const dto = validateDto(RecalculateBadgeSchema, req.body ?? {});
    const result = await badgeService.recalculate(String(req.params.id), dto.mode);
    return res.json({ success: true, ...result });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.get('/:id/awards', async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(
      Math.max(Number.parseInt(String(req.query.limit ?? '20'), 10) || 20, 1),
      100,
    );
    return res.json(await badgeService.listAwards(String(req.params.id), page, limit));
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.post('/:id/grant', async (req, res) => {
  try {
    const dto = validateDto(GrantBadgeSchema, req.body);
    const award = await badgeService.grant(String(req.params.id), dto);
    return res.status(201).json({ success: true, award });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBadgeRouter.delete('/:id/awards/:userId', async (req, res) => {
  try {
    await badgeService.revoke(
      String(req.params.id),
      String(req.params.userId),
      'ADMIN',
      'Admin thu hồi'
    );
    return res.json({ success: true });
  } catch (err) {
    return sendError(res, err);
  }
});
