import { Router } from 'express';
import { z } from 'zod';
import { AppError, enqueueDelivery, q } from '@hookpost/shared';

export const eventsRouter = Router();
const uuid = z.string().uuid();

const query = z.object({
  status: z.enum(['RECEIVED', 'DELIVERING', 'RETRYING', 'DELIVERED', 'FAILED']).optional(),
  endpointId: uuid.optional(),
  q: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});

eventsRouter.get('/', async (req, res, next) => {
  try {
    const f = query.parse(req.query);
    const p: any[] = [req.user!.id];
    const w = ['ep.user_id = $1'];
    if (f.status) { p.push(f.status); w.push(`ev.status = $${p.length}`); }
    if (f.endpointId) { p.push(f.endpointId); w.push(`ev.endpoint_id = $${p.length}`); }
    if (f.q) { p.push(`%${f.q.replace(/[%_]/g, '')}%`); w.push(`(ev.event_type ILIKE $${p.length} OR ev.external_id ILIKE $${p.length})`); }
    if (f.cursor) {
      const [ts, cid] = Buffer.from(f.cursor, 'base64url').toString().split('|');
      if (!ts || !uuid.safeParse(cid).success) throw new AppError(400, 'BAD_CURSOR', 'Invalid cursor');
      p.push(ts, cid);
      w.push(`(ev.received_at, ev.id) < ($${p.length - 1}::timestamptz, $${p.length}::uuid)`);
    }
    p.push(f.limit + 1);
    const rows = await q(
      `SELECT ev.id, ev.event_type, ev.status, ev.replay_count, ev.received_at, ev.received_at::text AS cursor_ts, ev.delivered_at, ev.next_retry_at,
              ep.id AS endpoint_id, ep.name AS endpoint_name,
              (SELECT COUNT(*)::int FROM delivery_attempts a WHERE a.event_id = ev.id AND a.replay_no = ev.replay_count) AS attempts
         FROM events ev JOIN endpoints ep ON ep.id = ev.endpoint_id
        WHERE ${w.join(' AND ')}
        ORDER BY ev.received_at DESC, ev.id DESC LIMIT $${p.length}`, p);
    const page = rows.slice(0, f.limit);
    const last = page[page.length - 1];
    res.json({
      events: page.map((e) => ({ id: e.id, eventType: e.event_type, status: e.status, replayCount: e.replay_count, receivedAt: e.received_at, deliveredAt: e.delivered_at, nextRetryAt: e.next_retry_at, endpointId: e.endpoint_id, endpointName: e.endpoint_name, attempts: e.attempts })),
      nextCursor: rows.length > f.limit && last ? Buffer.from(`${last.cursor_ts}|${last.id}`).toString('base64url') : null,
    });
  } catch (e) { next(e); }
});

eventsRouter.get('/:id', async (req, res, next) => {
  try {
    const [ev] = await q(
      `SELECT ev.*, ep.name AS endpoint_name FROM events ev JOIN endpoints ep ON ep.id = ev.endpoint_id WHERE ev.id = $1 AND ep.user_id = $2`,
      [uuid.parse(req.params.id), req.user!.id]);
    if (!ev) throw new AppError(404, 'NOT_FOUND', 'Event not found');
    const attempts = await q('SELECT attempt_no, replay_no, status_code, response_body, error, duration_ms, attempted_at FROM delivery_attempts WHERE event_id = $1 ORDER BY replay_no, attempt_no', [ev.id]);
    res.json({
      event: { id: ev.id, endpointId: ev.endpoint_id, endpointName: ev.endpoint_name, externalId: ev.external_id, eventType: ev.event_type, status: ev.status, replayCount: ev.replay_count, headers: ev.headers, rawBody: ev.raw_body, receivedAt: ev.received_at, deliveredAt: ev.delivered_at, nextRetryAt: ev.next_retry_at },
      attempts: attempts.map((a) => ({ attemptNo: a.attempt_no, replayNo: a.replay_no, statusCode: a.status_code, responseBody: a.response_body, error: a.error, durationMs: a.duration_ms, attemptedAt: a.attempted_at })),
    });
  } catch (e) { next(e); }
});

/** Atomic: only a FAILED or DELIVERED event can start a replay, so a double click cannot queue two. */
async function replayOne(userId: string, id: string) {
  const [r] = await q(
    `UPDATE events ev SET status = 'RECEIVED', replay_count = ev.replay_count + 1, next_retry_at = NULL
       FROM endpoints ep WHERE ev.id = $1 AND ep.id = ev.endpoint_id AND ep.user_id = $2 AND ev.status IN ('FAILED', 'DELIVERED')
     RETURNING ev.id, ev.replay_count`, [id, userId]);
  if (!r) {
    const [x] = await q('SELECT 1 FROM events ev JOIN endpoints ep ON ep.id = ev.endpoint_id WHERE ev.id = $1 AND ep.user_id = $2', [id, userId]);
    throw x ? new AppError(409, 'NOT_REPLAYABLE', 'This event is still being delivered') : new AppError(404, 'NOT_FOUND', 'Event not found');
  }
  await enqueueDelivery(r.id, r.replay_count);
  return r.replay_count as number;
}

eventsRouter.post('/replay-bulk', async (req, res, next) => {
  try {
    const { ids } = z.object({ ids: z.array(uuid).min(1).max(100) }).parse(req.body);
    const results = [];
    for (const id of ids) {
      try { await replayOne(req.user!.id, id); results.push({ id, ok: true }); }
      catch (e) { results.push({ id, ok: false, error: e instanceof AppError ? e.code : 'INTERNAL' }); }
    }
    res.json({ results });
  } catch (e) { next(e); }
});

eventsRouter.post('/:id/replay', async (req, res, next) => {
  try {
    const replayNo = await replayOne(req.user!.id, uuid.parse(req.params.id));
    res.status(202).json({ status: 'queued', replayNo });
  } catch (e) { next(e); }
});
