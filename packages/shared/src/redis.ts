import IORedis from 'ioredis';
import { env } from './env';

export const makeRedis = (forBull = false) =>
  new IORedis(env.REDIS_URL, forBull ? { maxRetriesPerRequest: null } : {});

export const redis = makeRedis();
export const UPDATES_CHANNEL = 'hookpost:updates';

/** Announce a change. The API's socket server picks it up and tells the right user's browser. */
export const publishUpdate = (m: Record<string, unknown>) => redis.publish(UPDATES_CHANNEL, JSON.stringify(m));

/** Fixed-window counter. Returns true while the caller is still under the limit. */
export async function allow(key: string, limit: number, windowSec: number): Promise<boolean> {
  const k = `${key}:${Math.floor(Date.now() / (windowSec * 1000))}`;
  const n = await redis.incr(k);
  if (n === 1) await redis.expire(k, windowSec * 2);
  return n <= limit;
}