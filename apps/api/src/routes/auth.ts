import argon2 from 'argon2';
import { Router, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { AppError, allow, env, q, token } from '@hookpost/shared';
import { requireAuth } from '../middleware/auth';

export const authRouter = Router();
const creds = z.object({
  email: z.string().email().max(200).transform((s) => s.toLowerCase()),
  password: z.string().min(8).max(200),
  name: z.string().max(100).optional(),
});

function issue(res: Response, u: { id: string; email: string }) {
  const t = jwt.sign({ sub: u.id, email: u.email }, env.JWT_SECRET, { expiresIn: '7d' });
  res.cookie('hp_session', t, { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production', maxAge: 7 * 864e5 });
  return t;
}
const pub = (u: any) => ({ id: u.id, email: u.email, name: u.name, isDemo: u.is_demo });

authRouter.post('/register', async (req, res, next) => {
  try {
    const b = creds.parse(req.body);
    if (!(await allow(`rl:auth:${req.ip}`, env.AUTH_ATTEMPTS_PER_15_MIN, 900))) throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Try again later');
    if ((await q('SELECT 1 FROM users WHERE email = $1', [b.email])).length) throw new AppError(409, 'EMAIL_TAKEN', 'That email is already registered');
    const [u] = await q('INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) RETURNING *', [b.email, await argon2.hash(b.password), b.name ?? null]);
    res.status(201).json({ user: pub(u), token: issue(res, u) });
  } catch (e) { next(e); }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const b = creds.pick({ email: true, password: true }).parse(req.body);
    if (!(await allow(`rl:auth:${req.ip}`, env.AUTH_ATTEMPTS_PER_15_MIN, 900))) throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Try again later');
    const [u] = await q('SELECT * FROM users WHERE email = $1', [b.email]);
    if (!u || !(await argon2.verify(u.password_hash, b.password))) throw new AppError(401, 'BAD_CREDENTIALS', 'Invalid email or password');
    res.json({ user: pub(u), token: issue(res, u) });
  } catch (e) { next(e); }
});

authRouter.post('/logout', (_req, res) => { res.clearCookie('hp_session'); res.json({ ok: true }); });
authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [u] = await q('SELECT * FROM users WHERE id = $1', [req.user!.id]);
    if (!u) throw new AppError(401, 'UNAUTHENTICATED', 'Account not found');
    res.json({ user: pub(u) });
  } catch (e) { next(e); }
});

/** One-click demo account for visitors. Disabled unless DEMO_ENABLED=true. */
authRouter.post('/demo', async (req, res, next) => {
  try {
    if (!env.DEMO_ENABLED) throw new AppError(404, 'NOT_FOUND', 'Demo is not enabled');
    if (!(await allow(`rl:auth:${req.ip}`, env.AUTH_ATTEMPTS_PER_15_MIN, 900))) throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Try again later');
    let [u] = await q('SELECT * FROM users WHERE email = $1', ['demo@hookpost.example']);
    if (!u) [u] = await q('INSERT INTO users (email, password_hash, name, is_demo) VALUES ($1, $2, $3, TRUE) RETURNING *', ['demo@hookpost.example', await argon2.hash(token('', 24)), 'Demo']);
    res.json({ user: pub(u), token: issue(res, u) });
  } catch (e) { next(e); }
});
