import { Router } from 'express';
import { AdminService } from '../services/adminService';

export const adminRouter = Router();
const adminService = new AdminService();

// Get all users
adminRouter.get('/users', async (_req, res) => {
  try {
    const users = await adminService.getAllUsers();
    return res.json({ users });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Get user by ID
adminRouter.get('/users/:id', async (req, res) => {
  try {
    const user = await adminService.getUserById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user });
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