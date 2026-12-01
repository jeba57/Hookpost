import { Router } from 'express';
import { q } from '@hookpost/shared';

export const statsRouter = Router();

statsRouter.get('/summary', async (req, res, next) => {
  try {
    const [r] = await q(
      `SELECT COUNT(*) FILTER (WHERE ev.status = 'DELIVERED')::int AS delivered,
              COUNT(*) FILTER (WHERE ev.status IN ('RECEIVED','DELIVERING','RETRYING'))::int AS in_flight,
              COUNT(*) FILTER (WHERE ev.status = 'FAILED')::int AS failed
         FROM events ev JOIN endpoints ep ON ep.id = ev.endpoint_id
        WHERE ep.user_id = $1 AND ev.received_at > NOW() - INTERVAL '24 hours'`, [req.user!.id]);
    const done = r.delivered + r.failed;
    res.json({ windowHours: 24, delivered: r.delivered, retrying: r.in_flight, failed: r.failed, successRate: done ? Math.round((r.delivered / done) * 1000) / 10 : null });
  } catch (e) { next(e); }
});

statsRouter.get('/timeseries', async (req, res, next) => {
  try {
    const rows = await q(
      `SELECT date_trunc('hour', ev.received_at) AS hour,
              COUNT(*) FILTER (WHERE ev.status = 'DELIVERED')::int AS delivered,
              COUNT(*) FILTER (WHERE ev.status = 'FAILED')::int AS failed
         FROM events ev JOIN endpoints ep ON ep.id = ev.endpoint_id
        WHERE ep.user_id = $1 AND ev.received_at > NOW() - INTERVAL '24 hours'
        GROUP BY 1 ORDER BY 1`, [req.user!.id]);
    res.json({ points: rows });
  } catch (e) { next(e); }
});
