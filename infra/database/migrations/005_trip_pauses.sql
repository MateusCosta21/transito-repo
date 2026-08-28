-- A stop is a place worth marking on the map; a pause is a wait worth putting on the
-- timeline. City driving is mostly the second, and storing only the first left every
-- timeline with nothing between departure and arrival.
ALTER TABLE trip_stops
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'STOP'
  CHECK (kind IN ('STOP', 'PAUSE'));

CREATE INDEX IF NOT EXISTS trip_stops_kind_idx ON trip_stops (trip_id, kind);
