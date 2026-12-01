# HookPost

A reliable webhook delivery, retry and replay engine.

HookPost sits between a service that sends webhooks (Razorpay, GitHub) and your own server. It verifies each webhook, stores it, delivers it to your server, retries automatically when delivery fails, and lets you replay anything that was missed.

**Status:** backend core is built and tested (stage 1 of 4). The dashboard, live updates over Socket.io, and deployment files are not built yet. See [docs/DEVLOG.md](docs/DEVLOG.md).

## The problem

When a customer pays, the payment provider sends your server a webhook. If your server is restarting or down at that moment, the message is lost and a paid order can stay Pending forever. Anyone can also send a fake request to a webhook address. HookPost receives first, checks authenticity, never loses an accepted event, and gives you a record and a replay.

## What works today

- Receives webhooks and verifies the sender's HMAC signature on the raw body (Razorpay, GitHub and a generic provider)
- Ignores duplicate events (unique constraint on endpoint and event id)
- Delivers to your server with a timeout and a signed request (`X-HookPost-Signature`)
- Retries with backoff and jitter (default 10 s, 30 s, 2 min, 10 min), never retries most 4xx replies
- Keeps events that still fail as `FAILED`, replayable in one call (single or bulk)
- Per-endpoint rate limits on ingest and on delivery
- Accounts (cookie or bearer token), encrypted endpoint secrets shown once, private-address blocking, test sender, demo login
- Events list with filters and keyset pagination, event detail with every attempt, summary stats

## How it works

```
Sender (Razorpay, GitHub)
      |  POST /ingest/:token
      v
  API server  --verify signature, drop duplicates, save-->  PostgreSQL
      |  add job
      v
    Redis queue  -->  Worker  --signed POST (timeout)-->  Your server
                         |  record every attempt
                         v
              PostgreSQL + update published on Redis  -->  (dashboard, stage 2)
```

## Quick start

Requirements: Node.js 20+, Docker Desktop.

```
git clone <repo-url>
cd hookpost
cp .env.example .env       # then set JWT_SECRET and ENCRYPTION_KEY (see the file)
npm install
npm run docker:up          # Postgres 16 and Redis 7
npm run migrate
npm run dev:api            # terminal 1
npm run dev:worker         # terminal 2
```

Try it: `POST /api/auth/demo` for a token, create an endpoint with `POST /api/endpoints`, then `POST /api/endpoints/:id/test`. Full steps in [docs/SETUP.md](docs/SETUP.md), routes in [docs/API.md](docs/API.md).

## Tests

```
npm run typecheck
npm test      # needs Postgres and Redis (docker:up). Uses a separate hookpost_test database and Redis db 1
```

13 integration tests cover signatures, duplicates, delivery, retries, timeouts, the 4xx rule, FAILED then replay with identical bytes, the burst limiter, access control, pagination and stats.

## Results

Not measured yet. Run `npm run load-test` (see the file header) and put your own numbers here, with the method.

| Measure | Result |
|---|---|
| Events accepted per second | [fill after load test] |
| p95 ingest latency | [fill] |

## Documentation

[Architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md), [API](docs/API.md), [database](docs/DATABASE.md), [setup](docs/SETUP.md), [testing](docs/TESTING.md), [UI design](docs/UI.md), [FAQ](docs/FAQ.md), [glossary](docs/GLOSSARY.md), [dev log](docs/DEVLOG.md). Design mockups are in [design/](design).

## Guarantees and limits

At-least-once delivery (receivers must ignore an event id they have already handled). No ordering guarantee. Events older than 30 days are deleted. Body limit 1 MB. Bodies are stored as UTF-8 text. Use test-mode data only.

## Licence

MIT. Author: Jeba (github.com/jeba57).
