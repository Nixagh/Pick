import { Router } from 'express';
import { badgeService } from '../services/badges/badgeService';

export const badgeRouter = Router();

badgeRouter.get('/', async (_req, res) => {
  try {
    return res.json({ badges: await badgeService.listPublicDefinitions() });
  } catch (err: any) {
    console.error('Badge catalog error:', err);
    return res.status(500).json({ error: 'Không tải được danh mục huy hiệu' });
  }
});
