// Test settings. Services come from TEST_DATABASE_URL / TEST_REDIS_URL, or the docker-compose defaults.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://hookpost:hookpost@localhost:5439/hookpost_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6381/1';
process.env.JWT_SECRET = 'test-secret-test-secret';
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.ALLOW_PRIVATE_TARGETS = 'true';
process.env.DEMO_ENABLED = 'true';
process.env.MAX_ATTEMPTS = '4';
process.env.RETRY_DELAYS_MS = '80,120,160,200';
process.env.DELIVERY_TIMEOUT_MS = '400';
process.env.DELIVERY_RPS_PER_ENDPOINT = '3';
process.env.AUTH_ATTEMPTS_PER_15_MIN = '1000';
