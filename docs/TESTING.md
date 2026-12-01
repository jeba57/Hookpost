# Testing

`npm test` runs integration tests against real Postgres and Redis (no mocks): signatures (valid, wrong, tampered), duplicates, 404 and 410, signed delivery with attempt record, retry then success, timeout as retryable, 400 not retried, FAILED after the last attempt then replay with identical bytes, the per-endpoint burst limiter, access control between two users, private-address blocking, pagination and stats, and the test sender. Tests use short delays (80 to 200 ms) and a 400 ms timeout.

Not yet covered: a paused endpoint with jobs already queued, worker crash recovery, the requeue and cleanup loops, and load behaviour. Run `npm run load-test` for ingest throughput and record your own numbers in the README.
