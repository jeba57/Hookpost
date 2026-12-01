import { DelayedError, UnrecoverableError, Worker } from 'bullmq';
import {
  QUEUE, UPDATES_CHANNEL, allow, assertPublicTarget, BlockedTargetError, decrypt, env, makeRedis, q, redis,
  retryDelays, signOutgoing, type DeliveryJob,
} from '@hookpost/shared';

/** 3xx and most 4xx mean the receiver rejected the data: retrying would not help. */
const permanentStatus = (s: number) => (s >= 300 && s < 400) || (s >= 400 && s < 500 && s !== 408 && s !== 429);
const jitter = (base: number) => Math.floor(Math.random() * Math.min(base * 0.1, 3000));

async function publish(userId: string, eventId: string, endpointId: string, status: string, attemptNo: number, nextRetryAt: Date | null) {
  await redis.publish(UPDATES_CHANNEL, JSON.stringify({ userId, eventId, endpointId, status, attemptNo, nextRetryAt }));
}

export function startWorker() {
  const connection = makeRedis(true);
  const delays = retryDelays();
  const nextDelay = (attemptsMade: number) => delays[Math.min(attemptsMade - 1, delays.length - 1)];

  const worker = new Worker<DeliveryJob>(
    QUEUE,
    async (job, token) => {
      const { eventId, replayNo } = job.data;
      const attemptNo = job.attemptsMade + 1;
      const [row] = await q(
        `SELECT ev.id, ev.raw_body, ev.content_type, ev.endpoint_id, ep.target_url, ep.signing_secret_enc, ep.is_active, ep.user_id
           FROM events ev JOIN endpoints ep ON ep.id = ev.endpoint_id WHERE ev.id = $1`, [eventId]);
      if (!row) throw new UnrecoverableError('Event no longer exists');

      // Paused endpoint: wait without using up an attempt.
      if (!row.is_active) { await job.moveToDelayed(Date.now() + 30_000, token); throw new DelayedError(); }
      // Per-endpoint delivery rate limit: push the job back a second instead of flooding a small receiver.
      if (!(await allow(`rl:del:${row.endpoint_id}`, env.DELIVERY_RPS_PER_ENDPOINT, 1))) {
        await job.moveToDelayed(Date.now() + 1000 + jitter(1000), token);
        throw new DelayedError();
      }

      await q(`UPDATE events SET status = 'DELIVERING', next_retry_at = NULL WHERE id = $1`, [eventId]);

      let statusCode: number | null = null, body: string | null = null, error: string | null = null, blocked = false;
      const t0 = Date.now();
      try {
        const url = new URL(row.target_url);
        await assertPublicTarget(url, env.ALLOW_PRIVATE_TARGETS);
        const ts = Math.floor(Date.now() / 1000).toString();
        const res = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          signal: AbortSignal.timeout(env.DELIVERY_TIMEOUT_MS),
          headers: {
            'content-type': row.content_type || 'application/json',
            'user-agent': 'HookPost/0.1',
            'x-hookpost-event-id': row.id,
            'x-hookpost-timestamp': ts,
            'x-hookpost-signature': signOutgoing(decrypt(row.signing_secret_enc), ts, row.raw_body),
            'x-hookpost-attempt': String(attemptNo),
          },
          body: row.raw_body,
        });
        statusCode = res.status;
        body = (await res.text()).slice(0, 4096);
      } catch (e: any) {
        blocked = e instanceof BlockedTargetError;
        error = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? `Timed out after ${env.DELIVERY_TIMEOUT_MS} ms` : String(e?.cause?.code ?? e?.message ?? e).slice(0, 500);
      }
      const duration = Date.now() - t0;
      if (statusCode !== null && statusCode >= 300 && statusCode < 400) error = 'The target replied with a redirect. Redirects are not followed';

      await q(
        `INSERT INTO delivery_attempts (event_id, attempt_no, replay_no, status_code, response_body, error, duration_ms) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [eventId, attemptNo, replayNo, statusCode, body, error, duration]);

      if (statusCode !== null && statusCode >= 200 && statusCode < 300) {
        await q(`UPDATE events SET status = 'DELIVERED', delivered_at = NOW(), next_retry_at = NULL WHERE id = $1`, [eventId]);
        await publish(row.user_id, eventId, row.endpoint_id, 'DELIVERED', attemptNo, null);
        return;
      }
      const permanent = blocked || (statusCode !== null && permanentStatus(statusCode));
      if (permanent || attemptNo >= env.MAX_ATTEMPTS) {
        await q(`UPDATE events SET status = 'FAILED', next_retry_at = NULL WHERE id = $1`, [eventId]);
        await publish(row.user_id, eventId, row.endpoint_id, 'FAILED', attemptNo, null);
        if (permanent) throw new UnrecoverableError(error ?? `Receiver replied ${statusCode}`);
        throw new Error('All attempts used');
      }
      const next = new Date(Date.now() + nextDelay(attemptNo));
      await q(`UPDATE events SET status = 'RETRYING', next_retry_at = $2 WHERE id = $1`, [eventId, next]);
      await publish(row.user_id, eventId, row.endpoint_id, 'RETRYING', attemptNo, next);
      throw new Error(error ?? `Receiver replied ${statusCode}`);
    },
    {
      connection,
      concurrency: env.WORKER_CONCURRENCY,
      settings: { backoffStrategy: (attemptsMade: number) => nextDelay(attemptsMade) + jitter(nextDelay(attemptsMade)) },
    },
  );
  worker.on('error', (e) => console.error('worker error', e));

  return { worker, stop: async () => { await worker.close(); connection.disconnect(); } };
}
