import { Router } from 'express';
import { AdminService } from '../services/adminService';
import { requireAdmin } from '../middleware/adminAuth';

export const adminRouter = Router();
const adminService = new AdminService();

// Public: frontend dùng để đọc hồ sơ của chính mình khi mở app (tự tạo user mặc định nếu chưa có)
adminRouter.get('/users/:id', async (req, res) => {
  try {
    const userId = req.params.id;
    let user = await adminService.getUserById(userId);
    if (!user) {
      user = await adminService.upsertUser(userId, 'Người chơi', 15);
    }
    return res.json({ user });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

adminRouter.use(requireAdmin);

// Get all users with server-side pagination
adminRouter.get('/users', async (req, res) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const search = (req.query.search as string) || '';

    // If no pagination requested (e.g. backward compatibility), return all
    if (!req.query.page && !req.query.limit && !req.query.search) {
      const users = await adminService.getAllUsers();
      return res.json({ users, total: users.length, page: 1, totalPages: 1 });
    }

    const { users, total } = await adminService.getUsersPaginated(page, limit, search);
    const totalPages = Math.ceil(total / limit) || 1;

    return res.json({ users, total, page, totalPages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Delete user
adminRouter.delete('/users/:id', async (req, res) => {
  try {
    const success = await adminService.deleteUser(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Không tìm thấy người dùng để xóa' });
    }
    return res.json({ success: true, message: 'Đã xóa người dùng thành công' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Update user score
adminRouter.patch('/users/:id', async (req, res) => {
  try {
    const { score } = req.body;
    if (typeof score !== 'number' || score < 0 || score > 30) {
      return res.status(400).json({ error: 'Score must be a number between 0 and 30' });
    }

    const user = await adminService.updateUserScore(req.params.id, score);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ success: true, user });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Sync Excel from SharePoint
adminRouter.post('/sync-excel', async (req, res) => {
  try {
    const { excelUrl, namesToSync } = req.body;
    if (!excelUrl) {
      return res.status(400).json({ error: 'Missing excelUrl' });
    }

    const result = await adminService.syncPointsFromExcel(excelUrl, namesToSync);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// In-memory or default spin config storage for Admin
let globalSpinConfig = {
  eventProbabilities: {
    ufo: 0.72,
    lightning: 0.07,
    sunbeam: 0.07,
    police: 0.07,
    tornado: 0.07,
  },
  defaultSpinMode: 'TRADITIONAL' as 'TRADITIONAL' | 'NEW_V2',
  defaultTheme: 'GLOOMY' as 'DAY' | 'NIGHT' | 'GLOOMY',
};

// Get Spin V2 Config
adminRouter.get('/spin-config', async (_req, res) => {
  try {
    return res.json({ config: globalSpinConfig });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Update Spin V2 Config
adminRouter.post('/spin-config', async (req, res) => {
  try {
    const { eventProbabilities, defaultSpinMode, defaultTheme } = req.body;
    if (eventProbabilities) {
      globalSpinConfig.eventProbabilities = {
        ...globalSpinConfig.eventProbabilities,
        ...eventProbabilities,
      };
    }
    if (defaultSpinMode) globalSpinConfig.defaultSpinMode = defaultSpinMode;
    if (defaultTheme) globalSpinConfig.defaultTheme = defaultTheme;

    return res.json({ success: true, config: globalSpinConfig });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});