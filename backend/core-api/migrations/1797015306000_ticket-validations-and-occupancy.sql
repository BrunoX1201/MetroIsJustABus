-- TASK-VAL-03: ticket validations and trip occupancy tables of the core-api (metro_core).
-- Source: .ai/sdd/specs/ticket-validation/design.md §3.2 (FD-04, FD-05, FD-08, FD-09, DD-01, DD-02, DD-05).
-- Expand-only migration compatible with ADR-0010. Does not alter existing network or ticketing tables.
-- Never edit this file once applied to a shared environment: corrections go in a new migration.

-- Up Migration

CREATE TABLE ticket_validations (
  id uuid PRIMARY KEY,
  operation_id text NOT NULL UNIQUE,
  request_hash char(64) NOT NULL,
  ticket_id uuid NOT NULL,
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  validator_id text NOT NULL,
  staff_account_id uuid NOT NULL,
  client_time timestamptz NOT NULL,
  validated_at timestamptz NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('accepted', 'rejected')),
  reason text NULL CHECK (
    (outcome = 'accepted' AND reason IS NULL)
    OR (outcome = 'rejected' AND reason IS NOT NULL AND reason IN (
      'already-validated-on-trip',
      'ticket-not-found',
      'ticket-exhausted',
      'ticket-expired'
    ))
  ),
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Declarative anti-passback invariant (DV-01, DD-02): at most 1 accepted validation per ticket and trip.
CREATE UNIQUE INDEX uq_ticket_validations_accepted_trip
  ON ticket_validations (ticket_id, trip_id)
  WHERE outcome = 'accepted';

-- Query indexes for occupancy-usage (FR-15).
CREATE INDEX idx_ticket_validations_ticket_id ON ticket_validations (ticket_id, validated_at DESC, id DESC);
CREATE INDEX idx_ticket_validations_trip_id ON ticket_validations (trip_id, validated_at DESC, id DESC);

CREATE TABLE trip_occupancy (
  id uuid PRIMARY KEY,
  trip_id uuid NOT NULL UNIQUE REFERENCES trips(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  accepted_validations integer NOT NULL DEFAULT 0 CHECK (accepted_validations >= 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Down Migration
-- Development only: production rollback never runs down migrations (ADR-0010).
DROP TABLE trip_occupancy;
DROP TABLE ticket_validations;
