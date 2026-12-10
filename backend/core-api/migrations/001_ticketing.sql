-- TASK-TP-04: ticketing schema of the core-api (metro_core).
-- Sources: .ai/sdd/specs/ticket-purchase/design.md §2 (tables and constraints), FD-03 (seed),
-- FD-09 and DV-01 (ticket lifecycle), backend/contracts/tickets.md §1.
-- Never edit this file once applied to a shared environment: corrections go in a new migration.

-- Up Migration

-- Current catalogue: one row per type; `version` increases when its conditions change (DD-01).
CREATE TABLE ticket_types (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  currency char(3) NOT NULL CHECK (currency = 'EUR'),
  validity_kind text NOT NULL CHECK (validity_kind IN ('journeys', 'duration')),
  journeys integer,
  duration_minutes integer,
  on_sale boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_types_validity_check CHECK (
    (validity_kind = 'journeys' AND journeys > 0 AND duration_minutes IS NULL)
    OR (validity_kind = 'duration' AND duration_minutes > 0 AND journeys IS NULL)
  )
);

-- Purchase record, never deleted (REQ-TP-10, DV-12). The unique pair is the idempotency scope (FD-05).
CREATE TABLE ticket_purchases (
  id uuid PRIMARY KEY,
  passenger_id uuid NOT NULL, -- no FK until accounts-access creates the accounts table
  idempotency_key text NOT NULL,
  request_hash char(64) NOT NULL,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id),
  ticket_type_version integer NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency char(3) NOT NULL,
  payment_method text NOT NULL CHECK (payment_method = 'simulated'),
  payment_status text NOT NULL CHECK (payment_status = 'approved'),
  response_body jsonb, -- original response, for replays (FD-07, DD-03); set in the same transaction
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_purchases_passenger_key_unique UNIQUE (passenger_id, idempotency_key)
);

-- Purchased right with a copy of the type's conditions (REQ-TP-03). Only the tickets module writes here.
CREATE TABLE tickets (
  id uuid PRIMARY KEY,
  passenger_id uuid NOT NULL,
  purchase_id uuid NOT NULL UNIQUE REFERENCES ticket_purchases (id),
  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id),
  ticket_type_version integer NOT NULL,
  name text NOT NULL,
  price_paid_cents integer NOT NULL CHECK (price_paid_cents >= 0),
  currency char(3) NOT NULL,
  validity_kind text NOT NULL CHECK (validity_kind IN ('journeys', 'duration')),
  journeys integer,
  duration_minutes integer,
  -- 'expired' is computed when reading, never stored (FD-09).
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'active', 'exhausted')),
  journeys_used integer NOT NULL DEFAULT 0 CHECK (journeys_used >= 0),
  activated_at timestamptz, -- first accepted validation (ticket-validation, consumeForValidation)
  expires_at timestamptz,   -- activated_at + duration_minutes, only for duration tickets
  purchased_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tickets_validity_check CHECK (
    (validity_kind = 'journeys' AND journeys > 0 AND duration_minutes IS NULL)
    OR (validity_kind = 'duration' AND duration_minutes > 0 AND journeys IS NULL)
  ),
  CONSTRAINT tickets_journeys_within_limit_check CHECK (journeys IS NULL OR journeys_used <= journeys),
  CONSTRAINT tickets_activation_check CHECK ((status = 'issued') = (activated_at IS NULL)),
  CONSTRAINT tickets_expiry_check CHECK (
    (expires_at IS NOT NULL) = (validity_kind = 'duration' AND activated_at IS NOT NULL)
  )
);

-- Passenger wallet, newest first, with a (purchased_at, id) cursor (design §3).
CREATE INDEX tickets_wallet_idx ON tickets (passenger_id, purchased_at DESC, id DESC);

-- FD-03 seed: fictitious values, the same as the frontend demo. Fixed ids so that tests and
-- consumers can reference them.
INSERT INTO ticket_types (id, code, name, description, price_cents, currency, validity_kind, journeys, duration_minutes)
VALUES
  ('01938a52-7c00-7000-8000-000000000001', 'single', 'Viagem simples',
   'Uma viagem na rede, ideal para deslocações pontuais.', 200, 'EUR', 'journeys', 1, NULL),
  ('01938a52-7c00-7000-8000-000000000002', 'day', 'Passe diário',
   'Viaja as vezes que precisares durante um dia.', 550, 'EUR', 'duration', NULL, 1440),
  ('01938a52-7c00-7000-8000-000000000003', 'monthly', 'Passe mensal',
   'Para quem faz da cidade o seu percurso habitual.', 3000, 'EUR', 'duration', NULL, 43200);

-- Down Migration
-- Development only: production rollback never runs down migrations (ADR-0010).
DROP TABLE tickets;
DROP TABLE ticket_purchases;
DROP TABLE ticket_types;
