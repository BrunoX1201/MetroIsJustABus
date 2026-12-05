CREATE TABLE IF NOT EXISTS subscriptions (id uuid PRIMARY KEY, passenger_id uuid NOT NULL, target_type text NOT NULL CHECK(target_type IN ('line','stop','trip')), target_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(passenger_id,target_type,target_id));
CREATE TABLE IF NOT EXISTS notification_preferences (passenger_id uuid PRIMARY KEY, enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS processed_events (event_id uuid PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS notifications (id uuid PRIMARY KEY, event_id uuid NOT NULL, passenger_id uuid NOT NULL, title text NOT NULL, message text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(event_id,passenger_id));
CREATE INDEX IF NOT EXISTS notifications_owner_time ON notifications(passenger_id,created_at DESC,id DESC);
