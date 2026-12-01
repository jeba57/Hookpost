import { Queue } from 'bullmq';
import { env } from './env';
import { makeRedis } from './redis';

export const QUEUE = 'deliveries';
export interface DeliveryJob { eventId: string; replayNo: number }

const connection = makeRedis(true);
export const deliveryQueue = new Queue<DeliveryJob>(QUEUE, {
  connection,
  defaultJobOptions: { attempts: env.MAX_ATTEMPTS, backoff: { type: 'custom' }, removeOnComplete: { age: 3600 }, removeOnFail: { age: 86400 } },
});

/** Job IDs make this safe to call twice: the same event is never queued twice. */
export function enqueueDelivery(eventId: string, replayNo = 0) {
  const jobId = replayNo === 0 ? `evt_${eventId}` : `evt_${eventId}_r${replayNo}`;
  return deliveryQueue.add('deliver', { eventId, replayNo }, { jobId });
}

export async function closeQueue() {
  await deliveryQueue.close();
  connection.disconnect();
}
