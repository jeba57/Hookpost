# Database

Source of truth: `db/migrations/001_init.sql`. Migrations run with `npm run migrate` and are tracked in `schema_migrations`.

| Table | Holds |
|---|---|
| `users` | email, password hash (argon2), demo flag |
| `endpoints` | owner, provider, public token, target URL, encrypted inbound and signing secrets, active flag |
| `events` | endpoint, external id, type, sanitized headers, content type, raw body, status, replay count, next retry time |
| `delivery_attempts` | event, attempt number, replay number, status code, trimmed response, error, duration |

Key constraints: `UNIQUE (endpoint_id, external_id)` makes duplicates harmless; `status` is a checked set; deleting an endpoint cascades to its events and attempts. Indexes cover the endpoint timeline, the status filter and attempts per event.
