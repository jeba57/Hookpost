import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env, pool, redis } from '@hookpost/shared';
import { requireAuth } from './middleware/auth';
import { errorHandler, notFound } from './middleware/error';
import { authRouter } from './routes/auth';
import { endpointsRouter } from './routes/endpoints';
import { eventsRouter } from './routes/events';
import { ingestRouter } from './routes/ingest';
import { statsRouter } from './routes/stats';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    const check = async (fn: () => Promise<unknown>) => { try { await fn(); return 'up'; } catch { return 'down'; } };
    const [postgres, redisStatus] = await Promise.all([check(() => pool.query('SELECT 1')), check(() => redis.ping())]);
    res.status(postgres === 'up' && redisStatus === 'up' ? 200 : 503).json({ api: 'up', postgres, redis: redisStatus });
  });

  app.use('/ingest', ingestRouter); // before the JSON parser: needs the raw body
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/auth', authRouter);
  app.use('/api/endpoints', requireAuth, endpointsRouter);
  app.use('/api/events', requireAuth, eventsRouter);
  app.use('/api/stats', requireAuth, statsRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
