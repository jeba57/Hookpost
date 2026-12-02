import { enqueueDelivery, publishUpdate, q, sanitizeHeaders, type Headers } from '@hookpost/shared';

/** Save first, queue second: once the row exists the event is safe, even if Redis is down. */
export async function storeAndEnqueue(userId: string, endpointId: string, raw: Buffer, headers: Headers, externalId: string, eventType?: string) {
  const ct = typeof headers['content-type'] === 'string' ? (headers['content-type'] as string) : null;
  const rows = await q<{ id: string }>(
    `INSERT INTO events (endpoint_id, external_id, event_type, headers, content_type, raw_body)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (endpoint_id, external_id) DO NOTHING
     RETURNING id`,
    [endpointId, externalId, eventType ?? null, JSON.stringify(sanitizeHeaders(headers)), ct, raw.toString('utf8')],
  );
  if (!rows[0]) return { duplicate: true as const };
  try {
    await enqueueDelivery(rows[0].id);
  } catch (e) {
    console.error('enqueue failed; the recovery job will queue it again', e);
  }
  await publishUpdate({ kind: 'created', userId, eventId: rows[0].id, endpointId, eventType: eventType ?? null, receivedAt: new Date().toISOString() }).catch(() => {});
  return { duplicate: false as const, id: rows[0].id };
}