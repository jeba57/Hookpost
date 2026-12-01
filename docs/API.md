# API

Errors always look like `{ "error": { "code": "...", "message": "..." } }`. Dashboard routes need a login cookie `hp_session` or `Authorization: Bearer <token>`.

## Public
| Method | Route | Notes |
|---|---|---|
| POST | `/ingest/:token` | Receive a webhook. 200 `accepted` or `duplicate`, 401 bad signature, 404 unknown, 410 paused, 413 too large, 429 rate limited |
| GET | `/health` | `{ api, postgres, redis }`, 503 if a store is down |

Signature headers: Razorpay `X-Razorpay-Signature` (hex HMAC-SHA256 of the raw body) and `X-Razorpay-Event-Id`; GitHub `X-Hub-Signature-256` (`sha256=` plus hex) and `X-GitHub-Delivery`; generic `X-Signature` and `X-Event-Id`. Without an event id header, a hash of the body is used. Confirm header names against each provider's current docs.

## Auth
`POST /api/auth/register`, `/login` (`{ email, password }`), `/logout`, `/demo` (when `DEMO_ENABLED=true`), `GET /api/auth/me`.

## Endpoints
| Method | Route | Notes |
|---|---|---|
| GET | `/api/endpoints` | List with ingest URL and last event time |
| POST | `/api/endpoints` | `{ name, provider, targetUrl, inboundSecret? }`. Returns `secrets` once |
| PATCH | `/api/endpoints/:id` | `{ name?, targetUrl?, isActive? }` |
| DELETE | `/api/endpoints/:id` | Deletes its events too |
| POST | `/api/endpoints/:id/rotate-secret` | `{ which: "signing" or "inbound" }`, returns the new secret once |
| POST | `/api/endpoints/:id/test` | Queues a sample event (202) |

For Razorpay and GitHub, set `inboundSecret` to the secret you configured in their dashboard. If you omit it, one is generated and shown once, and you paste it into the provider.

## Events and stats
| Method | Route | Notes |
|---|---|---|
| GET | `/api/events` | Filters `status`, `endpointId`, `q`, `limit` (max 100), `cursor`. Returns `nextCursor` |
| GET | `/api/events/:id` | Event with headers, raw body and all attempts |
| POST | `/api/events/:id/replay` | 202. FAILED or DELIVERED only; 409 while in flight |
| POST | `/api/events/replay-bulk` | `{ ids: [...] }`, up to 100, per-id results |
| GET | `/api/stats/summary` | Last 24 hours: delivered, retrying, failed, successRate |
| GET | `/api/stats/timeseries` | Hourly delivered and failed counts |

## What your server receives
```
POST <target url>
X-HookPost-Event-Id: <event id>
X-HookPost-Timestamp: <unix seconds>
X-HookPost-Signature: v1=<hex HMAC-SHA256 of "timestamp.body" with your signing secret>
X-HookPost-Attempt: <attempt number>
```
Verify the signature, reject old timestamps, ignore an event id you have already handled, and reply 2xx.
