CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name varchar(100) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO users (id, display_name)
VALUES ('00000000-0000-4000-8000-000000000001', 'Mateus')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;

CREATE TABLE IF NOT EXISTS trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL CHECK (status IN ('ACTIVE', 'FINISHED')),
  origin_label varchar(160),
  destination_label varchar(160),
  destination geography(Point, 4326),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  start_location geography(Point, 4326) NOT NULL,
  end_location geography(Point, 4326),
  distance_meters double precision NOT NULL DEFAULT 0 CHECK (distance_meters >= 0),
  total_duration_ms bigint NOT NULL DEFAULT 0 CHECK (total_duration_ms >= 0),
  moving_duration_ms bigint NOT NULL DEFAULT 0 CHECK (moving_duration_ms >= 0),
  stopped_duration_ms bigint NOT NULL DEFAULT 0 CHECK (stopped_duration_ms >= 0),
  average_speed_mps double precision NOT NULL DEFAULT 0 CHECK (average_speed_mps >= 0),
  maximum_speed_mps double precision NOT NULL DEFAULT 0 CHECK (maximum_speed_mps >= 0),
  stop_count integer NOT NULL DEFAULT 0 CHECK (stop_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'ACTIVE' AND finished_at IS NULL) OR (status = 'FINISHED' AND finished_at IS NOT NULL)),
  CHECK ((status = 'ACTIVE' AND end_location IS NULL) OR (status = 'FINISHED' AND end_location IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS trips_one_active_per_user_idx
  ON trips (user_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS trips_user_history_idx ON trips (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS trips_destination_gist_idx ON trips USING gist (destination);

CREATE TABLE IF NOT EXISTS trip_locations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  client_point_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL,
  position geography(Point, 4326) NOT NULL,
  speed_mps real CHECK (speed_mps IS NULL OR speed_mps >= 0),
  accuracy_m real NOT NULL CHECK (accuracy_m > 0 AND accuracy_m <= 50),
  altitude_m real,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trip_id, client_point_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS trip_locations_order_idx
  ON trip_locations (trip_id, recorded_at, id);
CREATE INDEX IF NOT EXISTS trip_locations_position_gist_idx
  ON trip_locations USING gist (position);

CREATE TABLE IF NOT EXISTS trip_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence >= 0),
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  duration_ms bigint NOT NULL CHECK (duration_ms >= 0),
  position geography(Point, 4326) NOT NULL,
  UNIQUE (trip_id, sequence),
  CHECK (ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS trip_stops_position_gist_idx ON trip_stops USING gist (position);

CREATE TABLE IF NOT EXISTS trip_summaries (
  trip_id uuid PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
  generator varchar(40) NOT NULL CHECK (generator = 'deterministic-v1'),
  content text NOT NULL CHECK (length(content) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
