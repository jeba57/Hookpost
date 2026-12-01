import { closeQueue, pool, redis } from '@hookpost/shared';
import { startWorker } from './deliveryWorker';
import { cleanupOld, requeueStuck } from './maintenance';

const { stop } = startWorker();
console.log('HookPost worker started');

const timers = [
  setInterval(() => requeueStuck().catch((e) => console.error('requeue failed', e)), 30_000),
  setInterval(() => cleanupOld().catch((e) => console.error('cleanup failed', e)), 60 * 60 * 1000),
];

/** Finish the current delivery before exiting, so a deploy never interrupts one. */
async function shutdown() {
  timers.forEach(clearInterval);
  await stop();
  await closeQueue();
  redis.disconnect();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
