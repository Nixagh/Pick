import { Router } from 'express';
import { roomPresetService } from '../services/roomPresetService';

export const roomPresetRouter = Router();

// Danh sách preset cho Lobby (công khai; preset chỉ chứa field host được phép).
roomPresetRouter.get('/', async (_req, res) => {
  try {
    const presets = await roomPresetService.list();
    return res.json({ presets });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});
