import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeQueue, migrate, pool, q, redis } from '@hookpost/shared';
import { attachSockets } from '../apps/api/src/sockets';
import { startWorker } from '../apps/worker/src/deliveryWorker';
import { app, makeEndpoint, makeUser, sendWebhook, startTarget, waitFor } from './helpers';

let worker: ReturnType<typeof startWorker>, realtime: ReturnType<typeof attachSockets>, server: http.Server, port: number;
const sockets: Socket[] = [];

beforeAll(async () => {
  await migrate(); await q('TRUNCATE users CASCADE');
  worker = startWorker();
  server = http.createServer(app);
  realtime = attachSockets(server);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  sockets.forEach((s) => s.close());
  await realtime?.close(); server?.close();
  await worker?.stop(); await closeQueue(); redis.disconnect(); await pool.end();
});

/** Connects and records every live message it receives. */
async function listen(token?: string) {
  const s = connect(`http://localhost:${port}`, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
  sockets.push(s);
  const got: { name: string; data: any }[] = [];
  for (const name of ['event:created', 'event:updated', 'stats:updated']) s.on(name, (data) => got.push({ name, data }));
  await new Promise<void>((res, rej) => { s.on('connect', () => res()); s.on('connect_error', (e) => rej(e)); });
  return got;
}
const body = (id: string) => JSON.stringify({ entity: 'event', event: 'payment.captured', id });

describe('live updates', () => {
  it('rejects a connection without a valid login', async () => {
    await expect(listen()).rejects.toThrow('UNAUTHENTICATED');
    await expect(listen('not-a-real-token')).rejects.toThrow('UNAUTHENTICATED');
  });

  it('tells the owner about a new event and its delivery, and nobody else', async () => {
    const a = await makeUser(), b = await makeUser();
    const gotA = await listen(a.token), gotB = await listen(b.token);
    const t = await startTarget((_n, res) => res.writeHead(200).end('ok'));
    const ep = await makeEndpoint(a.token, t.url);
    const r = await sendWebhook(ep, body('live1'), 'evt_live1');
    await waitFor(async () => gotA.some((m) => m.name === 'event:updated' && m.data.status === 'DELIVERED'));
    const created = gotA.find((m) => m.name === 'event:created')!;
    expect(created.data.eventId).toBe(r.body.id);
    expect(created.data.eventType).toBe('payment.captured');
    expect(gotA.some((m) => m.name === 'stats:updated')).toBe(true);
    await new Promise((res) => setTimeout(res, 200));
    expect(gotB).toEqual([]);
    t.close();
  });

  it('shows RETRYING with the next retry time, then DELIVERED', async () => {
    const u = await makeUser();
    const got = await listen(u.token);
    const t = await startTarget((n, res) => res.writeHead(n < 2 ? 500 : 200).end('x'));
    const ep = await makeEndpoint(u.token, t.url);
    await sendWebhook(ep, body('live2'), 'evt_live2');
    await waitFor(async () => got.some((m) => m.name === 'event:updated' && m.data.status === 'DELIVERED'));
    const statuses = got.filter((m) => m.name === 'event:updated').map((m) => m.data.status);
    expect(statuses).toEqual(['RETRYING', 'DELIVERED']);
    expect(got.find((m) => m.data.status === 'RETRYING')!.data.nextRetryAt).toBeTruthy();
    t.close();
  });
});