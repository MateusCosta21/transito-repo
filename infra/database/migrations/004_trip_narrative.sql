-- The generated note lives beside the deterministic summary, never replacing it: one is
-- assembled from measured facts and one is written by a model, and the difference must
-- stay visible. Null means no note — no key configured, the call failed, or the text
-- quoted a figure it was not given and was discarded.
ALTER TABLE trip_summaries
  ADD COLUMN IF NOT EXISTS narrative text,
  ADD COLUMN IF NOT EXISTS narrative_model text,
  ADD COLUMN IF NOT EXISTS narrative_created_at timestamptz;
