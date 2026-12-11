-- TASK-DIS-05: transactional outbox of the core-api (ADR-0005; disruptions design.md §3, §5.3, DD-07).
-- Shared by any producer of the core-api. Only creates objects (ADR-0010).

-- Up Migration

CREATE TABLE outbox_events (
  id uuid PRIMARY KEY, -- = eventId
  event_type text NOT NULL, -- routing key on metro.events
  envelope jsonb NOT NULL, -- the whole event, as published
  occurred_at timestamptz NOT NULL,
  published_at timestamptz NULL,
  attempts integer NOT NULL DEFAULT 0,
  last_error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_events_unpublished_idx ON outbox_events (created_at) WHERE published_at IS NULL;

-- Down Migration

DROP TABLE outbox_events;
