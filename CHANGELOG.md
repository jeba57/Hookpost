# Changelog

## 0.1.0 (backend core)
- Ingest route with HMAC verification (Razorpay, GitHub, generic), duplicate handling, raw body storage
- BullMQ delivery worker: timeout, signed outgoing requests, retries with backoff and jitter, FAILED state, 4xx rule
- Replay and bulk replay, per-endpoint delivery and ingest rate limits
- Auth (cookie or bearer), endpoints API with encrypted secrets, events and stats API, test sender, demo login
- SQL migrations, Docker Compose for Postgres and Redis, integration tests, CI
