-- TASK-DIS-05: disruptions of the core-api (metro_core).
-- Sources: .ai/sdd/specs/disruptions/design.md §3, DD-01, DD-02, DD-11; FD-04, FD-06, FD-07, FD-10, FD-12.
-- Only creates objects (ADR-0010). Never edit this file once applied to a shared environment.
-- The network-model tables (lines, stops, schedule_versions) do not exist yet: the foreign keys of the
-- target tables to them go in a later migration, after the network-consultation migrations
-- (review.md R-21, to be reviewed by David).

-- Up Migration

-- One row per disruption; never deleted (DV-12). The status is computed, never stored (FD-06).
CREATE TABLE disruptions (
  id uuid PRIMARY KEY,
  type text NOT NULL CHECK (type IN ('delay', 'cancellation', 'diversion', 'closure')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NULL,
  ended_at timestamptz NULL, -- only by the manual end (FD-06)
  delay_minutes integer NULL CHECK (delay_minutes IS NULL OR delay_minutes >= 1), -- FD-12: no upper bound
  description text NULL CHECK (description IS NULL OR char_length(description) BETWEEN 1 AND 500),
  version integer NOT NULL CHECK (version >= 1),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT disruptions_interval CHECK (ends_at IS NULL OR ends_at > starts_at),
  CONSTRAINT disruptions_delay_effect CHECK ((type = 'delay') = (delay_minutes IS NOT NULL))
);
CREATE INDEX disruptions_starts_at_idx ON disruptions (starts_at);
CREATE INDEX disruptions_ended_at_idx ON disruptions (ended_at);

-- Targets and not-served stops (DD-01). Replaced on update (R-09): insert and delete only.
CREATE TABLE disruption_lines (
  id uuid PRIMARY KEY,
  disruption_id uuid NOT NULL REFERENCES disruptions (id),
  line_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT disruption_lines_key UNIQUE (disruption_id, line_id)
);
CREATE INDEX disruption_lines_line_idx ON disruption_lines (line_id);

CREATE TABLE disruption_stops (
  id uuid PRIMARY KEY,
  disruption_id uuid NOT NULL REFERENCES disruptions (id),
  stop_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT disruption_stops_key UNIQUE (disruption_id, stop_id)
);
CREATE INDEX disruption_stops_stop_idx ON disruption_stops (stop_id);

-- Trip target = recurring schedule (FD-02). schedule_version stays 1 for the later FK anchored on revision 1.
CREATE TABLE disruption_trips (
  id uuid PRIMARY KEY,
  disruption_id uuid NOT NULL REFERENCES disruptions (id),
  schedule_id uuid NOT NULL,
  schedule_version integer NOT NULL DEFAULT 1 CHECK (schedule_version = 1),
  created_at timestamptz NOT NULL,
  CONSTRAINT disruption_trips_key UNIQUE (disruption_id, schedule_id)
);
CREATE INDEX disruption_trips_schedule_idx ON disruption_trips (schedule_id);

CREATE TABLE disruption_not_served_stops (
  id uuid PRIMARY KEY,
  disruption_id uuid NOT NULL REFERENCES disruptions (id),
  stop_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT disruption_not_served_stops_key UNIQUE (disruption_id, stop_id)
);
CREATE INDEX disruption_not_served_stops_stop_idx ON disruption_not_served_stops (stop_id);

-- Idempotency per operation (DD-02, ADR-0009). Inserted at the start of the transaction (R-01); never deleted.
CREATE TABLE disruption_operations (
  id uuid PRIMARY KEY,
  actor_id uuid NOT NULL,
  idempotency_key text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('register', 'update', 'end')),
  disruption_id uuid NOT NULL,
  request_hash char(64) NOT NULL,
  response_status integer NULL,
  response_body jsonb NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT disruption_operations_key UNIQUE (actor_id, idempotency_key),
  CONSTRAINT disruption_operations_disruption_fkey FOREIGN KEY (disruption_id) REFERENCES disruptions (id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT disruption_operations_response CHECK ((response_status IS NULL) = (response_body IS NULL))
);

-- Down Migration

DROP TABLE disruption_operations;
DROP TABLE disruption_not_served_stops;
DROP TABLE disruption_trips;
DROP TABLE disruption_stops;
DROP TABLE disruption_lines;
DROP TABLE disruptions;
