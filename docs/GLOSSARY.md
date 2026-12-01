# Glossary

| Term | Meaning |
|---|---|
| Webhook | A message one service sends to a web address of yours when something happens |
| Endpoint | A saved route: an ingest address plus the target server it forwards to |
| HMAC signature | A code from the message and a shared secret, proving the sender and that the message was not changed |
| Raw body | The exact bytes of the request, which the signature is calculated on |
| Idempotency | Doing the same request twice has the same result as once |
| Exponential backoff | Waiting longer after each failure |
| Jitter | A small random extra wait so retries do not all hit at once |
| Dead-letter | Events that failed every attempt, kept for inspection and replay (status FAILED) |
| Replay | Sending a stored event again |
| SSRF | Tricking a server into requesting internal addresses |
