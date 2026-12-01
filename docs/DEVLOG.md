# Development log

## Status
- [x] Database migration, shared package (env, crypto, SSRF guard, queue, providers)
- [x] Auth, endpoints API with encrypted secrets
- [x] Ingest route with signature check and duplicates
- [x] Worker: retries, backoff, FAILED state, 4xx rule, rate limits, recovery and cleanup loops
- [x] Replay and bulk replay
- [x] Events, event detail and stats API
- [x] Integration tests (13 passing) and CI workflow
- [x] Design mockups (landing and dashboard home)
- [ ] Live updates: Socket.io server using the Redis channel the worker already publishes to
- [ ] Next.js dashboard (themes, languages, sounds, all screens)
- [ ] Dockerfiles for API and worker, deployment
- [ ] Load test numbers, screenshots, demo GIF, README results

## Log
| Date | What I did | Decision or problem | Next |
|---|---|---|---|
| 2026-12-01 | Built the backend core and tests | Used pg and SQL migrations instead of Prisma (engine could not be downloaded to test) | Socket.io live updates |

## Pick it up again in five minutes
1. Read Status and the last log row.
2. `npm run docker:up`, `npm run migrate`, `npm run dev:api`, `npm run dev:worker`.
3. Create an endpoint and send a test event. It should turn DELIVERED.
4. `npm test`.
