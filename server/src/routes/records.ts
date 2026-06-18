import express from 'express';
import { getSyncRecords, getSyncStats } from '../utils/storage';
import { StatsQuery } from '../types';

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const records = await getSyncRecords();
    res.json(records.slice(0, limit));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/recent', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 10;
    const records = await getSyncRecords();
    res.json(records.slice(0, limit));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/stats', async (req, res) => {
  try {
    const query: StatsQuery = {};

    if (req.query.startDate) {
      query.startDate = parseInt(req.query.startDate as string);
    }
    if (req.query.endDate) {
      query.endDate = parseInt(req.query.endDate as string);
    }
    if (req.query.actions) {
      const actionsStr = req.query.actions as string;
      query.actions = actionsStr.split(',') as StatsQuery['actions'];
    }
    if (req.query.statuses) {
      const statusesStr = req.query.statuses as string;
      query.statuses = statusesStr.split(',') as StatsQuery['statuses'];
    }

    const stats = await getSyncStats(query);
    res.json(stats);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/by-date', async (req, res) => {
  try {
    const date = parseInt(req.query.date as string);
    if (!date) {
      return res.status(400).json({ error: 'date 参数是必需的' });
    }

    const limit = parseInt(req.query.limit as string) || 50;
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const allRecords = await getSyncRecords();
    const filtered = allRecords.filter(
      (r) => r.timestamp >= startOfDay.getTime() && r.timestamp <= endOfDay.getTime()
    );

    res.json(filtered.slice(0, limit));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
