import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AppError, env } from '@hookpost/shared';

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
  const t = req.cookies?.hp_session ?? bearer;
  if (!t) return next(new AppError(401, 'UNAUTHENTICATED', 'Log in to continue'));
  try {
    const p = jwt.verify(t, env.JWT_SECRET) as { sub: string; email: string };
    req.user = { id: p.sub, email: p.email };
    next();
  } catch {
    next(new AppError(401, 'UNAUTHENTICATED', 'Your session has expired. Log in again'));
  }
}
