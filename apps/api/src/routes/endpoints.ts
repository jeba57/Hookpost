import { Router } from 'express';
import { z } from 'zod';
import { AppError, assertPublicTarget, BlockedTargetError, encrypt, env, q, sha256, token, validateTargetUrl } from '@hookpost/shared';
import { storeAndEnqueue } from '../services/ingest';

export const endpointsRouter = Router();
const id = z.string().uuid();
const provider = z.enum(['RAZORPAY', 'GITHUB', 'OTHER']);

const view = (e: any) => ({
  id: e.id, name: e.name, provider: e.provider, targetUrl: e.target_url, isActive: e.is_active, createdAt: e.created_at,
  publicToken: e.public_token, ingestUrl: `${env.PUBLIC_API_URL}/ingest/${e.public_token}`, lastEventAt: e.last_event_at ?? null,
});

async function checkTarget(raw: string) {
  const u = validateTargetUrl(raw);
  try { await assertPublicTarget(u, env.ALLOW_PRIVATE_TARGETS); }
  catch (e) {
    if (e instanceof BlockedTargetError) throw new AppError(400, 'PRIVATE_TARGET', 'Private and local addresses are blocked. For local testing, use a tunnel such as ngrok');
    throw new AppError(400, 'UNRESOLVABLE_TARGET', 'That address could not be resolved');
  }
  return u.toString();
}
async function owned(userId: string, rawId: string) {
  const [e] = await q('SELECT * FROM endpoints WHERE id = $1 AND user_id = $2', [id.parse(rawId), userId]);
  if (!e) throw new AppError(404, 'NOT_FOUND', 'Endpoint not found');
  return e;
}

endpointsRouter.get('/', async (req, res, next) => {
  try {
    const rows = await q(`SELECT e.*, (SELECT MAX(received_at) FROM events WHERE endpoint_id = e.id) AS last_event_at FROM endpoints e WHERE e.user_id = $1 ORDER BY e.created_at DESC`, [req.user!.id]);
    res.json({ endpoints: rows.map(view) });
  } catch (e) { next(e); }
});

endpointsRouter.post('/', async (req, res, next) => {
  try {
    const b = z.object({ name: z.string().min(1).max(80), provider, targetUrl: z.string().max(2000), inboundSecret: z.string().min(8).max(200).optional() }).parse(req.body);
    if ((await q('SELECT COUNT(*)::int AS n FROM endpoints WHERE user_id = $1', [req.user!.id]))[0].n >= 20) throw new AppError(409, 'LIMIT_REACHED', 'You can have up to 20 endpoints');
    const target = await checkTarget(b.targetUrl);
    const inbound = b.inboundSecret ?? token('whin_', 24);
    const signing = token('whsec_', 24);
    const [e] = await q(
      `INSERT INTO endpoints (user_id, name, provider, public_token, target_url, inbound_secret_enc, signing_secret_enc)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [req.user!.id, b.name, b.provider, token('ep_', 12), target, encrypt(inbound), encrypt(signing)],
    );
    // Secrets are shown once, here. They are stored encrypted and never returned again.
    res.status(201).json({ endpoint: view(e), secrets: { inboundSecret: inbound, signingSecret: signing } });
  } catch (e) { next(e); }
});

endpointsRouter.patch('/:id', async (req, res, next) => {
  try {
    const cur = await owned(req.user!.id, req.params.id);
    const b = z.object({ name: z.string().min(1).max(80).optional(), targetUrl: z.string().max(2000).optional(), isActive: z.boolean().optional() }).parse(req.body);
    const target = b.targetUrl ? await checkTarget(b.targetUrl) : cur.target_url;
    const [e] = await q('UPDATE endpoints SET name = $2, target_url = $3, is_active = $4 WHERE id = $1 RETURNING *', [cur.id, b.name ?? cur.name, target, b.isActive ?? cur.is_active]);
    res.json({ endpoint: view(e) });
  } catch (e) { next(e); }
});

endpointsRouter.delete('/:id', async (req, res, next) => {
  try {
    const e = await owned(req.user!.id, req.params.id);
    await q('DELETE FROM endpoints WHERE id = $1', [e.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

endpointsRouter.post('/:id/rotate-secret', async (req, res, next) => {
  try {
    const e = await owned(req.user!.id, req.params.id);
    const which = z.object({ which: z.enum(['signing', 'inbound']) }).parse(req.body).which;
    const fresh = token(which === 'signing' ? 'whsec_' : 'whin_', 24);
    await q(`UPDATE endpoints SET ${which}_secret_enc = $2 WHERE id = $1`, [e.id, encrypt(fresh)]);
    res.json({ [`${which}Secret`]: fresh });
  } catch (e) { next(e); }
});

/** Test sender: creates a sample event for this endpoint and queues it like a real one. */
endpointsRouter.post('/:id/test', async (req, res, next) => {
  try {
    const e = await owned(req.user!.id, req.params.id);
    const nonce = token('', 6);
    const sample: Record<string, [string, unknown]> = {
      RAZORPAY: ['payment.captured', { entity: 'event', event: 'payment.captured', payload: { payment: { entity: { id: `pay_test_${nonce}`, amount: 50000, currency: 'INR', status: 'captured' } } } }],
      GITHUB: ['push', { ref: 'refs/heads/main', repository: { full_name: 'example/repo' }, pusher: { name: 'test' } }],
      OTHER: ['test.event', { event: 'test.event', id: nonce }],
    };
    const [type, body] = sample[e.provider];
    const raw = Buffer.from(JSON.stringify(body));
    const r = await storeAndEnqueue(req.user!.id, e.id, raw, { 'content-type': 'application/json', 'x-hookpost-test': '1' }, `evt_test_${nonce}_${sha256(raw).slice(0, 6)}`, type);
    res.status(202).json({ status: 'queued', id: (r as any).id });
  } catch (e) { next(e); }
});
