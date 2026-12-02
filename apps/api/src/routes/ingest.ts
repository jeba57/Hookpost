import express, { Router } from 'express';
import { AppError, allow, decrypt, env, providers, q, sha256 } from '@hookpost/shared';
import { storeAndEnqueue } from '../services/ingest';

export const ingestRouter = Router();

/** Public route. Uses the raw body parser, because signatures are calculated on the exact bytes. */
ingestRouter.post('/:token', express.raw({ type: () => true, limit: '1mb' }), async (req, res, next) => {
  try {
    const [ep] = await q('SELECT id, user_id, provider, is_active, inbound_secret_enc FROM endpoints WHERE public_token = $1', [req.params.token]);
    if (!ep) throw new AppError(404, 'UNKNOWN_ENDPOINT', 'Unknown endpoint');
    if (!ep.is_active) throw new AppError(410, 'ENDPOINT_PAUSED', 'This endpoint is paused');
    if (!(await allow(`rl:ingest:${ep.id}`, env.INGEST_RPM_PER_ENDPOINT, 60))) {
      res.setHeader('Retry-After', '60');
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests for this endpoint');
    }
    const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const provider = providers[ep.provider];
    if (!provider.verify(raw, req.headers, decrypt(ep.inbound_secret_enc))) throw new AppError(401, 'BAD_SIGNATURE', 'Signature did not match');
    const externalId = provider.externalId(req.headers) ?? sha256(raw);
    const r = await storeAndEnqueue(ep.user_id, ep.id, raw, req.headers, externalId, provider.eventType(req.headers, raw));
    res.status(200).json(r.duplicate ? { status: 'duplicate' } : { status: 'accepted', id: r.id });
  } catch (e) {
    next(e);
  }
});