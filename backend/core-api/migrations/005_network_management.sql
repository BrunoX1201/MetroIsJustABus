ALTER TABLE bus_lines ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS network_history (id uuid PRIMARY KEY, line_id text NOT NULL REFERENCES bus_lines(id), kind text NOT NULL CHECK(kind IN ('line','schedule')), version integer NOT NULL, actor_id uuid NOT NULL REFERENCES accounts(id), snapshot jsonb NOT NULL, changed_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS network_history_line_time ON network_history(line_id,changed_at,id);
