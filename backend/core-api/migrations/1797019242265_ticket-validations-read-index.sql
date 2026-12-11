-- TASK-OCC-05: read index for the validation history without a ticketId/tripId filter (occupancy-usage DD-03).
-- Expand-only and idempotent, compatible with ADR-0010. Does not alter ticket_validations.
-- Never edit this file once applied to a shared environment: corrections go in a new migration.

-- Up Migration

CREATE INDEX IF NOT EXISTS idx_ticket_validations_validated_at
  ON ticket_validations (validated_at DESC, id DESC);

-- Down Migration
-- Development only: production rollback never runs down migrations (ADR-0010).
DROP INDEX IF EXISTS idx_ticket_validations_validated_at;
