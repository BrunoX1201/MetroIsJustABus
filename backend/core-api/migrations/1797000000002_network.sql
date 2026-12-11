-- Up Migration

CREATE TABLE lines (
  id uuid PRIMARY KEY,
  source_code text NOT NULL UNIQUE,
  line_type text NOT NULL CHECK (line_type IN ('urban', 'suburban')),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stops (
  id uuid PRIMARY KEY,
  source_stop_id text NOT NULL UNIQUE,
  source_code text NOT NULL UNIQUE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE line_stops (
  id uuid PRIMARY KEY,
  line_id uuid NOT NULL REFERENCES lines (id),
  stop_id uuid NOT NULL REFERENCES stops (id),
  direction text NOT NULL CHECK (direction IN ('P-S', 'S-P')),
  pattern_no integer NOT NULL CHECK (pattern_no > 0),
  position integer NOT NULL CHECK (position > 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (line_id, direction, pattern_no, position)
);

CREATE TABLE schedule_versions (
  id uuid PRIMARY KEY,
  schedule_id uuid NOT NULL,
  line_id uuid NOT NULL REFERENCES lines (id),
  source_trip_id text,
  direction text NOT NULL CHECK (direction IN ('P-S', 'S-P')),
  final_destination text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  day_variant text NOT NULL CHECK (day_variant IN ('weekday', 'saturday', 'sunday')),
  time_zone text NOT NULL CHECK (time_zone = 'Europe/Lisbon'),
  effective_from date NOT NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (id, line_id, schedule_id),
  UNIQUE (schedule_id, version)
);

CREATE UNIQUE INDEX schedule_versions_published_effective_key
  ON schedule_versions (schedule_id, effective_from DESC) WHERE published_at IS NOT NULL;
CREATE INDEX schedule_versions_published_line_variant_idx
  ON schedule_versions (line_id, day_variant, schedule_id, effective_from DESC) WHERE published_at IS NOT NULL;

CREATE TABLE schedule_stop_times (
  id uuid PRIMARY KEY,
  schedule_version_id uuid NOT NULL REFERENCES schedule_versions (id),
  stop_id uuid NOT NULL REFERENCES stops (id),
  position integer NOT NULL CHECK (position > 0),
  local_time time(0) without time zone NOT NULL CHECK (local_time < TIME '24:00:00'),
  day_offset smallint NOT NULL DEFAULT 0 CHECK (day_offset >= 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (schedule_version_id, position)
);

CREATE TABLE trips (
  id uuid PRIMARY KEY,
  line_id uuid NOT NULL REFERENCES lines (id),
  schedule_id uuid NOT NULL,
  service_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (id, line_id, schedule_id, service_date),
  UNIQUE (schedule_id, service_date)
);

CREATE TABLE trip_versions (
  id uuid PRIMARY KEY,
  trip_id uuid NOT NULL,
  schedule_version_id uuid NOT NULL,
  line_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  service_date date NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (trip_id, version),
  FOREIGN KEY (trip_id, line_id, schedule_id, service_date)
    REFERENCES trips (id, line_id, schedule_id, service_date),
  FOREIGN KEY (schedule_version_id, line_id, schedule_id)
    REFERENCES schedule_versions (id, line_id, schedule_id)
);

CREATE UNIQUE INDEX trip_versions_current_trip_key ON trip_versions (trip_id) WHERE is_current;
CREATE INDEX trip_versions_current_line_date_idx ON trip_versions (line_id, service_date) WHERE is_current;

CREATE TABLE trip_stop_times (
  id uuid PRIMARY KEY,
  trip_version_id uuid NOT NULL REFERENCES trip_versions (id),
  stop_id uuid NOT NULL REFERENCES stops (id),
  position integer NOT NULL CHECK (position > 0),
  planned_at timestamptz(0) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (trip_version_id, position)
);

CREATE INDEX trip_stop_times_stop_planned_idx ON trip_stop_times (stop_id, planned_at);
