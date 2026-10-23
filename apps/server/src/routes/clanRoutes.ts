import { Router } from 'express';
import { ClanRepository } from '../repositories/ClanRepository';
import { requireAdmin } from '../middleware/adminAuth';

export const clanRouter = Router();
const clanRepo = new ClanRepository();

// ── Public ────────────────────────────────────────────────────────────────────

/** GET /api/clans  – list all clans (used by frontend game) */
clanRouter.get('/', async (_req, res) => {
  try {
    const clans = await clanRepo.findAll();
    return res.json({ clans });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/** GET /api/clans/:id */
clanRouter.get('/:id', async (req, res) => {
  try {
    const clan = await clanRepo.findById(req.params.id);
    if (!clan) return res.status(404).json({ error: 'Không tìm thấy tộc/hệ' });
    return res.json({ clan });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ── Admin (write) ─────────────────────────────────────────────────────────────

/**
 * POST /api/clans
 * Body: { id, name, description?, imageBase64?, imageMimeType?, imageUrl?, order? }
 */
clanRouter.post('/', requireAdmin, async (req, res) => {
  try {
    const { id, name, description, imageBase64, imageMimeType, imageUrl, order } = req.body;
    if (!id || !name) {
      return res.status(400).json({ error: 'id và name là bắt buộc' });
    }
    const clan = await clanRepo.create({ id, name, description, imageBase64, imageMimeType, imageUrl, order });
    return res.status(201).json({ clan });
  } catch (err: any) {
    if (err.code === 11000) {
      return res.status(409).json({ error: `ID "${req.body.id}" đã tồn tại` });
    }
    return res.status(500).json({ error: err.message });
  }
});

/**
 * PATCH /api/clans/:id
 * Body: { name?, description?, imageBase64?, imageMimeType?, imageUrl?, order? }
 */
clanRouter.patch('/:id', requireAdmin, async (req, res) => {
  try {
    const { name, description, imageBase64, imageMimeType, imageUrl, order } = req.body;
    const clan = await clanRepo.update(String(req.params.id), { name, description, imageBase64, imageMimeType, imageUrl, order });
    if (!clan) return res.status(404).json({ error: 'Không tìm thấy tộc/hệ' });
    return res.json({ clan });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/** DELETE /api/clans/:id */
clanRouter.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const success = await clanRepo.delete(String(req.params.id));
    if (!success) return res.status(404).json({ error: 'Không tìm thấy tộc/hệ' });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/clans/bulk-upsert
 * Body: { clans: Array<{id, name, description?, imageBase64?, imageMimeType?, imageUrl?, order?}> }
 * Used by the upload script.
 */
clanRouter.post('/bulk-upsert', requireAdmin, async (req, res) => {
  try {
    const { clans } = req.body;
    if (!Array.isArray(clans) || clans.length === 0) {
      return res.status(400).json({ error: 'clans array is required' });
    }
    const result = await clanRepo.upsertMany(clans);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});
