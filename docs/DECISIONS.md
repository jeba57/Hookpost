# Design decisions

| Decision | Reason | Alternative not chosen |
|---|---|---|
| Receive first, deliver later | Sender gets a fast 200 and never times out | Forwarding inside the request |
| Separate worker process | A slow delivery never blocks new webhooks | Delivering inside the API |
| Postgres for records, Redis for the queue | Durable and queryable vs fast for jobs | One store for both |
| Save before queueing | Nothing is lost if Redis fails | Queue first |
| Store the raw body exactly | Signatures depend on exact bytes; replay sends identical data | Parsed JSON only |
| Unique constraint on (endpoint, event id) | The database enforces it even if code has a bug | A check in code only |
| BullMQ | Retries, delays, restarts handled | setTimeout or cron |
| Custom backoff with jitter | Predictable schedule, no retry storms | Fixed interval |
| No retry on most 4xx | The receiver rejects the data; retrying wastes attempts | Retry everything |
| FAILED as a status | Simple queries, one history per event | Separate dead-letter table |
| AES-256-GCM for secrets | The server must read them to sign | Plain text |
| JWT in an httpOnly cookie (bearer also accepted) | Not readable by page scripts | Token in local storage |
| Private addresses blocked as targets, redirects not followed | Stops using the engine to reach internal services | Any URL |
| **`pg` with plain SQL migrations instead of Prisma** | The build environment could not download Prisma's engine binaries, so Prisma code could not be tested. Raw SQL also makes the unique-violation and replay queries explicit. Swapping to Prisma later is possible: the schema is in `db/migrations/001_init.sql` | Prisma (the original plan) |
| Fixed-window Redis counters for rate limits | Simple and cheap | Sliding window |
| Per-endpoint delivery limit by delaying the job | Does not use up an attempt | Dropping or failing the job |
