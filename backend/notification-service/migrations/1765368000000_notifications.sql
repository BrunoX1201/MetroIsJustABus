-- TASK-NOT-04: schema of the notification-service (metro_notifications).
-- Source: .ai/sdd/specs/notifications/design.md §3 (FD-02..FD-09, DD-02, DD-04).
-- No foreign keys to accounts or network: those tables live in other databases (principle 1).
-- Never edit this file once applied to a shared environment: corrections go in a new migration.

-- Up Migration

-- Subscriptions are never deleted: cancelling fills cancelled_at (FD-05).
-- The idempotency key and request hash are columns of the row (FD-04, DD-02).
CREATE TABLE subscriptions (
  id uuid PRIMARY KEY,
  passenger_id uuid NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('line', 'stop', 'trip')),
  target_id uuid NOT NULL,
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{8,128}$'),
  request_hash char(64) NOT NULL,
  cancelled_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_idempotency_key_unique UNIQUE (passenger_id, idempotency_key)
);

-- At most one active subscription per passenger and target (FD-04, against concurrent requests).
CREATE UNIQUE INDEX subscriptions_active_target_unique
  ON subscriptions (passenger_id, target_type, target_id)
  WHERE cancelled_at IS NULL;

-- Recipient selection by target (design §5).
CREATE INDEX subscriptions_active_target_idx
  ON subscriptions (target_type, target_id)
  WHERE cancelled_at IS NULL;

-- One row per passenger who changed a preference; no row = everything on (DV-08).
CREATE TABLE notification_preferences (
  id uuid PRIMARY KEY,
  passenger_id uuid NOT NULL UNIQUE,
  delay boolean NOT NULL,
  cancellation boolean NOT NULL,
  diversion boolean NOT NULL,
  closure boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Processed events (ADR-0005, principle 8): never deleted.
CREATE TABLE processed_events (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  event_type text NOT NULL,
  disruption_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  outcome text NOT NULL CHECK (outcome IN ('notified', 'stale')),
  processed_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX processed_events_disruption_version_idx ON processed_events (disruption_id, version);

-- Inbox (FR-21, DV-08): never deleted; at most one notification per event and passenger (REQ-NOT-05).
CREATE TABLE notifications (
  id uuid PRIMARY KEY,
  passenger_id uuid NOT NULL,
  event_id uuid NOT NULL,
  disruption_id uuid NOT NULL,
  event_type text NOT NULL,
  disruption_type text NOT NULL CHECK (disruption_type IN ('delay', 'cancellation', 'diversion', 'closure')),
  version integer NOT NULL CHECK (version >= 1),
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_event_passenger_unique UNIQUE (event_id, passenger_id)
);

CREATE INDEX notifications_inbox_idx ON notifications (passenger_id, created_at DESC, id DESC);

-- Down Migration
-- Development only: production rollback never runs down migrations (ADR-0010).
DROP TABLE notifications;
DROP TABLE processed_events;
DROP TABLE notification_preferences;
DROP TABLE subscriptions;
