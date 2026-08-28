-- Real accounts replace the fixed demo user. Both columns are nullable so the existing
-- row survives the migration: it is claimed by the first registration, which carries its
-- trips along without moving a single row.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS created_password_at timestamptz;

-- Addresses are compared already lowercased by the application, so a plain unique index
-- is enough and avoids depending on the citext extension.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (email) WHERE email IS NOT NULL;

-- An account without a password cannot be signed in to; the demo row is exactly that
-- until somebody claims it.
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_credentials_complete;
ALTER TABLE users
  ADD CONSTRAINT users_credentials_complete
  CHECK ((email IS NULL AND password_hash IS NULL) OR (email IS NOT NULL AND password_hash IS NOT NULL));
