CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT,
  is_demo       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE endpoints (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  provider           TEXT NOT NULL CHECK (provider IN ('RAZORPAY','GITHUB','OTHER')),
  public_token       TEXT NOT NULL UNIQUE,
  target_url         TEXT NOT NULL,
  inbound_secret_enc TEXT NOT NULL,
  signing_secret_enc TEXT NOT NULL,
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_endpoints_user ON endpoints(user_id);

CREATE TABLE events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id  UUID NOT NULL REFERENCES endpoints(id) ON DELETE CASCADE,
  external_id  TEXT NOT NULL,
  event_type   TEXT,
  headers      JSONB NOT NULL DEFAULT '{}'::jsonb,
  content_type TEXT,
  raw_body     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'RECEIVED'
               CHECK (status IN ('RECEIVED','DELIVERING','RETRYING','DELIVERED','FAILED')),
  replay_count INT NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  received_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  UNIQUE (endpoint_id, external_id)
);
CREATE INDEX idx_events_endpoint_time ON events(endpoint_id, received_at DESC);
CREATE INDEX idx_events_status_time   ON events(status, received_at DESC);

CREATE TABLE delivery_attempts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id      UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  attempt_no    INT NOT NULL CHECK (attempt_no >= 1),
  replay_no     INT NOT NULL DEFAULT 0,
  status_code   INT,
  response_body TEXT,
  error         TEXT,
  duration_ms   INT,
  attempted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_attempts_event ON delivery_attempts(event_id, replay_no, attempt_no);
