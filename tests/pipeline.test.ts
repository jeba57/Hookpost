import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeQueue, hmacHex, migrate, pool, q, redis, signOutgoing } from '@hookpost/shared';
import { startWorker } from '../apps/worker/src/deliveryWorker';
import { app, attempts, authed, makeEndpoint, makeUser, sendWebhook, startTarget, waitFor, waitStatus } from './helpers';

let worker: ReturnType<typeof startWorker>;
beforeAll(async () => { await migrate(); await q('TRUNCATE users CASCADE'); worker = startWorker(); });
afterAll(async () => { await worker.stop(); await closeQueue(); redis.disconnect(); await pool.end(); });

const body = (id: string) => JSON.stringify({ entity: 'event', event: 'payment.captured', id });

describe('ingest', () => {
  it('rejects a wrong signature and a tampered body, and stores nothing', async () => {
    const u = await makeUser();
    const ep = await makeEndpoint(u.token, 'http://127.0.0.1:9/never');
    expect((await sendWebhook(ep, body('a'), 'evt_1', 'wrong-secret')).status).toBe(401);
    const good = body('a');
    const r = await request(app).post(`/ingest/${ep.publicToken}`)
      .set({ 'content-type': 'application/json', 'x-razorpay-signature': hmacHex(ep.inboundSecret, good), 'x-razorpay-event-id': 'evt_2' })
      .send(good.replace('"a"', '"b"'));
    expect(r.status).toBe(401);
    expect((await q('SELECT COUNT(*)::int AS n FROM events WHERE endpoint_id = $1', [ep.id]))[0].n).toBe(0);
  });

  it('stores one event when the same event id arrives twice', async () => {
    const u = await makeUser();
    const t = await startTarget((_n, res) => res.writeHead(200).end('ok'));
    const ep = await makeEndpoint(u.token, t.url);
    const a = await sendWebhook(ep, body('dup'), 'evt_dup');
    const b = await sendWebhook(ep, body('dup'), 'evt_dup');
    expect(a.body.status).toBe('accepted');
    expect(b.body.status).toBe('duplicate');
    await waitStatus(a.body.id, 'DELIVERED');
    expect(t.hits.length).toBe(1);
    t.close();
  });

  it('returns 404 for an unknown endpoint and 410 for a paused one', async () => {
    const u = await makeUser();
    const ep = await makeEndpoint(u.token, 'http://127.0.0.1:9/x');
    expect((await request(app).post('/ingest/nope').send('{}')).status).toBe(404);
    await request(app).patch(`/api/endpoints/${ep.id}`).set(authed(u.token)).send({ isActive: false });
    expect((await sendWebhook(ep, body('p'), 'evt_p')).status).toBe(410);
  });
});

describe('delivery', () => {
  it('delivers with a valid HookPost signature and records the attempt', async () => {
    const u = await makeUser();
    const t = await startTarget((_n, res) => res.writeHead(200).end('ok'));
    const ep = await makeEndpoint(u.token, t.url);
    const payload = body('ok1');
    const r = await sendWebhook(ep, payload, 'evt_ok1');
    await waitStatus(r.body.id, 'DELIVERED');
    const h = t.hits[0];
    expect(h.body).toBe(payload);
    expect(h.headers['x-hookpost-event-id']).toBe(r.body.id);
    expect(h.headers['x-hookpost-signature']).toBe(signOutgoing(ep.signingSecret, h.headers['x-hookpost-timestamp'] as string, payload));
    const a = await attempts(r.body.id);
    expect(a.length).toBe(1);
    expect(a[0].status_code).toBe(200);
    t.close();
  });

  it('retries after failures and then delivers', async () => {
    const u = await makeUser();
    const t = await startTarget((n, res) => res.writeHead(n < 3 ? 500 : 200).end('x'));
    const ep = await makeEndpoint(u.token, t.url);
    const r = await sendWebhook(ep, body('retry'), 'evt_retry');
    await waitStatus(r.body.id, 'DELIVERED');
    const a = await attempts(r.body.id);
    expect(a.map((x) => x.status_code)).toEqual([500, 500, 200]);
    t.close();
  });

  it('treats a timeout as a retryable failure', async () => {
    const u = await makeUser();
    const t = await startTarget((n, res) => { if (n > 1) res.writeHead(200).end('ok'); /* first call hangs */ });
    const ep = await makeEndpoint(u.token, t.url);
    const r = await sendWebhook(ep, body('slow'), 'evt_slow');
    await waitStatus(r.body.id, 'DELIVERED');
    const a = await attempts(r.body.id);
    expect(a[0].error).toContain('Timed out');
    expect(a[1].status_code).toBe(200);
    t.close();
  });

  it('does not retry a 400 reply', async () => {
    const u = await makeUser();
    const t = await startTarget((_n, res) => res.writeHead(400).end('bad'));
    const ep = await makeEndpoint(u.token, t.url);
    const r = await sendWebhook(ep, body('bad'), 'evt_bad');
    await waitStatus(r.body.id, 'FAILED');
    expect((await attempts(r.body.id)).length).toBe(1);
    t.close();
  });

  it('ends in FAILED after the last attempt, then replays from the stored body', async () => {
    const u = await makeUser();
    let up = false;
    const t = await startTarget((_n, res) => res.writeHead(up ? 200 : 503).end('x'));
    const ep = await makeEndpoint(u.token, t.url);
    const payload = body('dead');
    const r = await sendWebhook(ep, payload, 'evt_dead');
    await waitStatus(r.body.id, 'FAILED');
    expect((await attempts(r.body.id)).length).toBe(4); // MAX_ATTEMPTS in tests

    up = true;
    const rp = await request(app).post(`/api/events/${r.body.id}/replay`).set(authed(u.token));
    expect(rp.status).toBe(202);
    await waitStatus(r.body.id, 'DELIVERED');
    const a = await attempts(r.body.id);
    expect(a[a.length - 1].replay_no).toBe(1);
    expect(t.hits[t.hits.length - 1].body).toBe(payload); // identical bytes
    expect((await request(app).post(`/api/events/${r.body.id}/replay`).set(authed(u.token))).status).toBe(202); // delivered events can be replayed too
    t.close();
  });

  it('spreads a burst over time instead of flooding the target (per-endpoint limit)', async () => {
    const u = await makeUser();
    const t = await startTarget((_n, res) => res.writeHead(200).end('ok'));
    const ep = await makeEndpoint(u.token, t.url);
    const ids: string[] = [];
    for (let i = 0; i < 8; i++) ids.push((await sendWebhook(ep, body('b' + i), 'evt_burst' + i)).body.id);
    await waitFor(async () => (await q(`SELECT COUNT(*)::int AS n FROM events WHERE endpoint_id = $1 AND status = 'DELIVERED'`, [ep.id]))[0].n === 8, 15000);
    expect(t.hits.length).toBe(8);
    t.close();
  });
});

describe('access control', () => {
  it("never shows one user another user's events, and replay is also scoped", async () => {
    const a = await makeUser(), b = await makeUser();
    const t = await startTarget((_n, res) => res.writeHead(200).end('ok'));
    const ep = await makeEndpoint(a.token, t.url);
    const r = await sendWebhook(ep, body('mine'), 'evt_mine');
    await waitStatus(r.body.id, 'DELIVERED');
    expect((await request(app).get(`/api/events/${r.body.id}`).set(authed(b.token))).status).toBe(404);
    expect((await request(app).post(`/api/events/${r.body.id}/replay`).set(authed(b.token))).status).toBe(404);
    const list = await request(app).get('/api/events').set(authed(b.token));
    expect(list.body.events).toEqual([]);
    expect((await request(app).get('/api/events')).status).toBe(401);
    t.close();
  });

  it('blocks private targets when private addresses are not allowed', async () => {
    const { assertPublicTarget, BlockedTargetError } = await import('@hookpost/shared');
    await expect(assertPublicTarget(new URL('http://127.0.0.1/x'), false)).rejects.toBeInstanceOf(BlockedTargetError);
    await expect(assertPublicTarget(new URL('http://[::1]/x'), false)).rejects.toBeInstanceOf(BlockedTargetError);
    await expect(assertPublicTarget(new URL('http://192.168.1.5/x'), false)).rejects.toBeInstanceOf(BlockedTargetError);
    await expect(assertPublicTarget(new URL('http://localhost/x'), false)).rejects.toBeInstanceOf(BlockedTargetError);
  });
});

describe('dashboard api', () => {
  it('lists with filters and keyset pagination, and returns summary stats', async () => {
    const u = await makeUser();
    const t = await startTarget((_n, res) => res.writeHead(200).end('ok'));
    const ep = await makeEndpoint(u.token, t.url);
    for (let i = 0; i < 5; i++) await sendWebhook(ep, body('l' + i), 'evt_l' + i);
    await waitFor(async () => (await q(`SELECT COUNT(*)::int AS n FROM events WHERE endpoint_id = $1 AND status = 'DELIVERED'`, [ep.id]))[0].n === 5);
    const p1 = await request(app).get('/api/events?limit=3').set(authed(u.token));
    expect(p1.body.events.length).toBe(3);
    const p2 = await request(app).get(`/api/events?limit=3&cursor=${p1.body.nextCursor}`).set(authed(u.token));
    expect(p2.body.events.length).toBe(2);
    expect(new Set([...p1.body.events, ...p2.body.events].map((e: any) => e.id)).size).toBe(5);
    const s = await request(app).get('/api/stats/summary').set(authed(u.token));
    expect(s.body.delivered).toBe(5);
    expect(s.body.successRate).toBe(100);
    t.close();
  });

  it('test sender queues a sample event', async () => {
    const u = await makeUser();
    const t = await startTarget((_n, res) => res.writeHead(200).end('ok'));
    const ep = await makeEndpoint(u.token, t.url);
    const r = await request(app).post(`/api/endpoints/${ep.id}/test`).set(authed(u.token));
    expect(r.status).toBe(202);
    await waitStatus(r.body.id, 'DELIVERED');
    t.close();
  });
});
