# Setup

Prerequisites: Node.js 20+, Docker Desktop, Git. Optional: ngrok or Cloudflare Tunnel for real webhooks.

```
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # paste into ENCRYPTION_KEY
npm install && npm run docker:up && npm run migrate
npm run dev:api     # terminal 1
npm run dev:worker  # terminal 2
```
Set `ALLOW_PRIVATE_TARGETS=true` in `.env` for local development so a target on localhost is accepted.

## Receiving real webhooks while developing
Razorpay and GitHub cannot reach localhost. Start a tunnel to the API port, set `PUBLIC_API_URL` to the tunnel address, create an endpoint, and paste its ingest URL into the provider's test-mode webhook settings (use the same secret on both sides).

## Environment variables
See `.env.example`. Defaults: 5 s delivery timeout, 5 attempts, delays 10 s, 30 s, 2 min, 10 min, 10 concurrent deliveries, 10 deliveries per second per endpoint, 600 ingest requests per minute per endpoint, 30 days retention.

## Common problems
| Problem | Fix |
|---|---|
| Every signature rejected | The body must reach the verifier unparsed. Use the ingest route unchanged, and the same secret as the provider |
| Redis connection refused | Docker is not running, or `REDIS_URL` is wrong |
| Events stay RECEIVED | The worker is not running, or uses a different Redis |
| Target rejected as private | Set `ALLOW_PRIVATE_TARGETS=true` for local development only |
| Razorpay shows failures | The tunnel address changed. Update the webhook URL |
