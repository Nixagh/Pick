import { Router } from 'express';
import { bgmService } from '../services/bgm/bgmService';

export const bgmRouter = Router();

bgmRouter.get('/config', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    return res.json(await bgmService.getPublicConfig());
  } catch (err: any) {
    console.error('Không tải được cấu hình nhạc nền:', err);
    return res.status(500).json({ error: 'Không tải được cấu hình nhạc nền' });
  }
});
