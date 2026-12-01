import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { createApp } from '../apps/api/src/app';
import { hmacHex, q } from '@hookpost/shared';

export const app = createApp();

export async function makeUser() {
  const email = `u${Date.now()}${Math.floor(Math.random() * 1e6)}@test.dev`;
  const r = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  return { token: r.body.token as string, id: r.body.user.id as string };
}
export const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function makeEndpoint(token: string, targetUrl: string, provider = 'RAZORPAY') {
  const r = await request(app).post('/api/endpoints').set(authed(token)).send({ name: 'test endpoint', provider, targetUrl });
  if (r.status !== 201) throw new Error('endpoint create failed: ' + JSON.stringify(r.body));
  return { ...r.body.endpoint, ...r.body.secrets } as { id: string; publicToken: string; inboundSecret: string; signingSecret: string };
}

export function sendWebhook(ep: { publicToken: string; inboundSecret: string }, body: string, eventId: string, secret = ep.inboundSecret) {
  return request(app).post(`/ingest/${ep.publicToken}`)
    .set({ 'content-type': 'application/json', 'x-razorpay-signature': hmacHex(secret, body), 'x-razorpay-event-id': eventId })
    .send(body);
}

export async function startTarget(handler: (n: number, res: http.ServerResponse) => void) {
  const hits: { headers: http.IncomingHttpHeaders; body: string }[] = [];
  const srv = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => { hits.push({ headers: req.headers, body: Buffer.concat(chunks).toString() }); handler(hits.length, res); });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/hook`, hits, close: () => { srv.closeAllConnections(); srv.close(); } };
}

export async function waitFor<T>(fn: () => Promise<T | undefined | false>, ms = 10000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v as T;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
}
export const eventStatus = async (id: string) => (await q('SELECT status FROM events WHERE id = $1', [id]))[0]?.status as string;
export const waitStatus = (id: string, want: string) => waitFor(async () => (await eventStatus(id)) === want ? want : false);
export const attempts = (id: string) => q('SELECT * FROM delivery_attempts WHERE event_id = $1 ORDER BY replay_no, attempt_no', [id]);
