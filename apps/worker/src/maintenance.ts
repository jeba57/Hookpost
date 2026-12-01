import { enqueueDelivery, env, q } from '@hookpost/shared';

/** Events saved but never queued (for example Redis was down) are queued again. Safe to repeat: job IDs dedupe. */
export async function requeueStuck(): Promise<number> {
  const rows = await q<{ id: string; replay_count: number }>(
    `SELECT id, replay_count FROM events WHERE status = 'RECEIVED' AND received_at < NOW() - INTERVAL '60 seconds' LIMIT 100`);
  for (const r of rows) await enqueueDelivery(r.id, r.replay_count);
  return rows.length;
}

/** Deletes events (and their attempts) older than the retention window. */
export async function cleanupOld(): Promise<number> {
  const rows = await q(`DELETE FROM events WHERE received_at < NOW() - make_interval(days => $1) RETURNING 1`, [env.RETENTION_DAYS]);
  return rows.length;
}
