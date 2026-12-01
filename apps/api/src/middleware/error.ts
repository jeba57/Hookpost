import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '@hookpost/shared';

export const notFound = (_req: Request, _res: Response, next: NextFunction) => next(new AppError(404, 'NOT_FOUND', 'Route not found'));

/** Every error leaves the API in one shape: { error: { code, message } } */
export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) return void res.status(err.status).json({ error: { code: err.code, message: err.message } });
  if (err instanceof ZodError) return void res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') } });
  if (err?.type === 'entity.too.large') return void res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Request body is too large' } });
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
}
