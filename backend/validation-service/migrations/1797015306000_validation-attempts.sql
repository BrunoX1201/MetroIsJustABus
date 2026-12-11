-- TASK-VAL-03: schema of the validation-service (metro_validation).
-- Source: .ai/sdd/specs/ticket-validation/design.md §3.1 (FD-05, DD-03, R-03, R-08).
-- Expand-only migration compatible with ADR-0010. No foreign keys to metro_core (principle 1).
-- Never edit this file once applied to a shared environment: corrections go in a new migration.

-- Up Migration

CREATE TABLE validation_attempts (
  id uuid PRIMARY KEY,
  operation_id text NOT NULL UNIQUE,
  request_hash char(64) NOT NULL,
  ticket_id uuid NOT NULL,
  trip_id uuid NOT NULL,
  validator_id text NOT NULL,
  staff_account_id uuid NOT NULL,
  client_time timestamptz NOT NULL,
  attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'rejected_request', 'core_timeout', 'core_unavailable', 'core_error')),
  last_http_status integer NULL,
  last_validation_id uuid NULL,
  last_outcome text NULL CHECK (last_outcome IS NULL OR last_outcome IN ('accepted', 'rejected')),
  last_reason text NULL,
  last_trace_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Down Migration
-- Development only: production rollback never runs down migrations (ADR-0010).
DROP TABLE validation_attempts;
