ALTER TABLE ticket_types DROP CONSTRAINT IF EXISTS ticket_types_check;
ALTER TABLE ticket_types DROP CONSTRAINT IF EXISTS ticket_types_rights_check;
UPDATE ticket_types SET duration_minutes=90,description='Uma viagem; ativa na primeira validação por 90 minutos.',version=2,updated_at=now() WHERE code='single' AND version=1;
UPDATE ticket_types SET name='Livre 90',description='Viagens ilimitadas durante 90 minutos após a primeira validação.',duration_minutes=90,version=2,updated_at=now() WHERE code='day' AND version=1;
UPDATE ticket_types SET name='Livre 90 legado',description='Modalidade histórica indisponível para novas compras.',duration_minutes=90,on_sale=false,version=2,updated_at=now() WHERE code='monthly' AND version=1;
ALTER TABLE ticket_types ADD CONSTRAINT ticket_types_rights_check CHECK (
  (validity_kind='journeys' AND journeys > 0 AND duration_minutes > 0)
  OR (validity_kind='duration' AND duration_minutes > 0 AND journeys IS NULL)
);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS activated_at timestamptz;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS remaining_journeys integer;
CREATE TABLE IF NOT EXISTS validations (
  id uuid PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  request_hash char(64) NOT NULL,
  ticket_id uuid NOT NULL,
  trip_id text NOT NULL,
  service_date date NOT NULL,
  validator_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  actor_id uuid NOT NULL REFERENCES accounts(id),
  decision text NOT NULL CHECK(decision IN ('accepted','rejected')),
  reason text NOT NULL,
  passenger_id uuid REFERENCES accounts(id),
  expires_at timestamptz,
  response_body jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS validations_trip_accepted ON validations(trip_id,service_date) WHERE decision='accepted';
CREATE INDEX IF NOT EXISTS validations_passenger ON validations(passenger_id,received_at DESC);
