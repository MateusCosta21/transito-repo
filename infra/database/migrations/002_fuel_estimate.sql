-- Fuel is estimated, never measured: the vehicle's consumption and the price per litre are
-- constants only the driver can supply, so they live per user and are read at finish time.
CREATE TABLE IF NOT EXISTS vehicle_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  urban_km_per_liter double precision NOT NULL CHECK (urban_km_per_liter > 0),
  highway_km_per_liter double precision NOT NULL CHECK (highway_km_per_liter > 0),
  idle_liters_per_hour double precision NOT NULL CHECK (idle_liters_per_hour >= 0),
  fuel_price_per_liter numeric(10, 3) NOT NULL CHECK (fuel_price_per_liter >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The result is frozen onto the trip, price included: correcting the pump price tomorrow
-- must not silently rewrite what last month's trips cost. Null means the trip was finished
-- before a profile existed, which is different from a trip that cost nothing.
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS fuel_liters double precision CHECK (fuel_liters >= 0),
  ADD COLUMN IF NOT EXISTS fuel_cost numeric(12, 4) CHECK (fuel_cost >= 0),
  ADD COLUMN IF NOT EXISTS fuel_idle_liters double precision CHECK (fuel_idle_liters >= 0),
  ADD COLUMN IF NOT EXISTS fuel_idle_duration_ms bigint CHECK (fuel_idle_duration_ms >= 0),
  ADD COLUMN IF NOT EXISTS fuel_price_per_liter numeric(10, 3) CHECK (fuel_price_per_liter >= 0);
