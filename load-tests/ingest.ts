/**
 * Measures how fast the ingest route accepts signed webhooks.
 * Needs the API and worker running, plus a Razorpay-type endpoint whose details you pass in.
 *
 *   INGEST_URL=http://localhost:4000/ingest/ep_xxxx INBOUND_SECRET=whin_xxxx \
 *   TOTAL=2000 CONCURRENCY=50 npm run load-test
 *
 * Copy your own numbers into the README. Do not publish numbers you did not measure.
 */
import { createHmac, randomUUID } from 'node:crypto';

const url = process.env.INGEST_URL, secret = process.env.INBOUND_SECRET;
if (!url || !secret) { console.error('Set INGEST_URL and INBOUND_SECRET'); process.exit(1); }
const total = Number(process.env.TOTAL ?? 1000), conc = Number(process.env.CONCURRENCY ?? 25);

const lat: number[] = [];
let next = 0, ok = 0, dup = 0, limited = 0, bad = 0;

async function worker() {
  while (next < total) {
    const i = next++;
    const body = JSON.stringify({ event: 'payment.captured', n: i });
    const t0 = performance.now();
    const r = await fetch(url!, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': createHmac('sha256', secret!).update(body).digest('hex'), 'x-razorpay-event-id': `load_${randomUUID()}` },
      body,
    });
    lat.push(performance.now() - t0);
    if (r.status === 200) ok++; else if (r.status === 429) limited++; else bad++;
    void dup;
  }
}

const start = performance.now();
await Promise.all(Array.from({ length: conc }, worker));
const secs = (performance.now() - start) / 1000;
lat.sort((a, b) => a - b);
const p = (x: number) => lat[Math.min(lat.length - 1, Math.floor(lat.length * x))].toFixed(1);
console.log({ total, concurrency: conc, seconds: secs.toFixed(2), requestsPerSecond: Math.round(total / secs), accepted: ok, rateLimited: limited, errors: bad, p50ms: p(0.5), p95ms: p(0.95), p99ms: p(0.99) });
