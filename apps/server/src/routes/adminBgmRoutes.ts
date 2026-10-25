import express, { Response, Router } from 'express';
import { config } from '../config';
import { bgmService } from '../services/bgm/bgmService';
import { parseBgmConfigUpdate } from '../services/bgm/bgmValidation';
import { HttpError } from '../utils/httpError';

export const adminBgmRouter = Router();

const sendError = (res: Response, err: any) => {
  const tooLarge = err?.type === 'entity.too.large';
  const status = tooLarge ? 413 : err instanceof HttpError ? err.statusCode : 500;
  const message = tooLarge
    ? 'Tệp nhạc vượt quá giới hạn cho phép'
    : err?.message || 'Không xử lý được yêu cầu nhạc nền';
  if (status >= 500) console.error('Lỗi API nhạc nền:', err);
  return res.status(status).json({ error: message });
};

adminBgmRouter.get('/', async (_req, res) => {
  try {
    return res.json(await bgmService.getAdminState());
  } catch (err) {
    return sendError(res, err);
  }
});

adminBgmRouter.post('/tracks', async (req, res) => {
  try {
    const track = await bgmService.createUrlTrack({
      name: req.body?.name,
      url: req.body?.url,
    });
    return res.status(201).json({ success: true, track });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBgmRouter.post(
  '/tracks/upload',
  express.raw({ type: () => true, limit: config.bgmMaxFileBytes }),
  async (req, res) => {
    try {
      const track = await bgmService.createFileTrack({
        name: req.query.name,
        filename: req.query.filename,
        mimeType: req.header('content-type'),
        data: req.body,
      });
      return res.status(201).json({ success: true, track });
    } catch (err) {
      return sendError(res, err);
    }
  },
);

adminBgmRouter.patch('/tracks/:id', async (req, res) => {
  try {
    const track = await bgmService.updateTrack(String(req.params.id), {
      name: req.body?.name,
      url: req.body?.url,
    });
    return res.json({ success: true, track });
  } catch (err) {
    return sendError(res, err);
  }
});

adminBgmRouter.delete('/tracks/:id', async (req, res) => {
  try {
    return res.json(await bgmService.deleteTrack(String(req.params.id)));
  } catch (err) {
    return sendError(res, err);
  }
});

adminBgmRouter.put('/config', async (req, res) => {
  try {
    const slots = parseBgmConfigUpdate(req.body);
    const state = await bgmService.updateConfig(slots);
    return res.json({ success: true, ...state });
  } catch (err) {
    return sendError(res, err);
  }
});
