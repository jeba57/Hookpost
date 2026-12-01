# FAQ

**Why not send the webhook straight to my server?**
Then a restart or a slow reply loses the event. HookPost saves the event first and delivers it after, so an accepted event is never lost.

**Why two programs (API and worker)?**
A slow or crashing delivery must not stop new webhooks from being received. They share Postgres and Redis only.

**Is any event ever lost?**
An event is saved before the sender gets a 200. After that it is retried, and if every attempt fails it stays as `FAILED` until you replay it. The one exception is events older than the retention window (30 days by default). If Redis is down when a webhook arrives, the event is still saved, and the worker queues it again within about a minute of Redis coming back.

**What if my server receives the same event twice?**
It can happen when a worker crashes mid-delivery, or when a timeout hides a request that actually succeeded. Every delivery carries the same `X-HookPost-Event-Id`, so your server should ignore an id it has already handled.

**Are events delivered in order?**
No. Retries and parallel workers can reorder events. If order matters, use the timestamps or the provider's own sequence data.

**How do I know a webhook really came from Razorpay or GitHub?**
HookPost checks the provider's HMAC signature on the exact raw body, using the secret you saved for that endpoint. A wrong or tampered request gets a 401 and nothing is stored.

**How does my server know the request came from HookPost?**
Each delivery has `X-HookPost-Signature` (HMAC-SHA256 of `timestamp.body` with your signing secret) and `X-HookPost-Timestamp`. Verify the signature and reject old timestamps.

**Which address do I paste where?**
Your own server's address goes into HookPost (the target). HookPost's ingest address goes into Razorpay or GitHub.

**Why is my localhost address rejected?**
Private and local addresses are blocked so the engine cannot be used to reach internal services. For local work set `ALLOW_PRIVATE_TARGETS=true`, and use a tunnel such as ngrok so Razorpay or GitHub can reach the API.

**Can I see why a delivery failed?**
Yes. Every attempt is recorded with the status code, a trimmed response, the error and how long it took (`GET /api/events/:id`).

**Why are some failures not retried?**
Most 4xx replies mean your server rejected the data, so sending it again would fail the same way. Timeouts, connection errors, 5xx, 408 and 429 are retried.

**Does it work with Stripe or other providers?**
Add one entry to `packages/shared/src/providers.ts` with that provider's signature rule and event id header. Razorpay, GitHub and a generic signed provider are included.

**Where are my secrets kept?**
Endpoint secrets are encrypted at rest (AES-256-GCM) and shown once, when created or rotated.

**Is it used in production?**
No. It is a portfolio project. Use test-mode data only.
