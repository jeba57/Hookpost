import 'dotenv/config';
import { z } from 'zod';

const bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(16),
  ENCRYPTION_KEY: z.string().min(1),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  PUBLIC_API_URL: z.string().default('http://localhost:4000'),
  PORT: z.coerce.number().default(4000),
  DELIVERY_TIMEOUT_MS: z.coerce.number().default(5000),
  MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  RETRY_DELAYS_MS: z.string().default('10000,30000,120000,600000'),
  WORKER_CONCURRENCY: z.coerce.number().default(10),
  DELIVERY_RPS_PER_ENDPOINT: z.coerce.number().default(10),
  INGEST_RPM_PER_ENDPOINT: z.coerce.number().default(600),
  RETENTION_DAYS: z.coerce.number().default(30),
  AUTH_ATTEMPTS_PER_15_MIN: z.coerce.number().default(10),
  ALLOW_PRIVATE_TARGETS: bool,
  DEMO_ENABLED: bool,
});

export const env = schema.parse(process.env);
export const retryDelays = () => env.RETRY_DELAYS_MS.split(',').map((n) => Number(n.trim()));
