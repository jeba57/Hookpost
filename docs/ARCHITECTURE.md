# Architecture

| Component | Responsibility | Never does |
|---|---|---|
| API server (`apps/api`) | Receives webhooks, serves the dashboard API | Delivers webhooks |
| Worker (`apps/worker`) | Delivers, retries, records attempts, re-queues stuck events, cleans old events | Talks to browsers |
| PostgreSQL | Permanent record: users, endpoints, events, attempts | Holds the queue |
| Redis | BullMQ queue, rate-limit counters, update channel `hookpost:updates` | Is the only copy of an event |
| `packages/shared` | Env, crypto, SSRF guard, DB, queue, providers | |

## Life of one event
1. Arrives at `POST /ingest/:token`, raw body kept.
2. Signature verified for the endpoint's provider; wrong signature returns 401 and stores nothing.
3. Saved as RECEIVED (a duplicate event id is ignored), then queued, then the sender gets 200.
4. Worker marks it DELIVERING, sends a signed POST with a timeout, records the attempt.
5. 2xx makes it DELIVERED. A retryable failure makes it RETRYING and BullMQ schedules the next attempt. Other 4xx or the last attempt make it FAILED.
6. Replay sets RECEIVED again, bumps `replay_count` and queues a new job for the same stored body.

## Status changes
| From | To | Trigger |
|---|---|---|
| (new) | RECEIVED | Accepted and saved |
| RECEIVED | DELIVERING | Worker starts an attempt |
| DELIVERING | DELIVERED | Target replies 2xx |
| DELIVERING | RETRYING | Timeout, connection error, 5xx, 408, 429, attempts remain |
| RETRYING | DELIVERING | Next scheduled attempt |
| DELIVERING | FAILED | Other 4xx, a redirect, a blocked address, or the last attempt failed |
| FAILED or DELIVERED | RECEIVED | Replay |

## When something breaks
| Failure | Result |
|---|---|
| Target down | Retries, then FAILED and replayable |
| Worker crashes mid-delivery | BullMQ re-runs the job; the receiver may see it twice, hence the stable `X-HookPost-Event-Id` |
| Redis down when a webhook arrives | Event is already in Postgres; the worker's recovery loop (every 30 s) queues events stuck in RECEIVED for over 60 s |
| Postgres down | Ingest returns an error, so the sender retries |
| Same event sent twice | Unique constraint ignores the second |
