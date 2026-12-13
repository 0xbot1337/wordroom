ALTER TABLE sessions ADD COLUMN active_at timestamptz,
  ADD COLUMN owner_sent timestamptz, ADD COLUMN owner_hash bytea,
  ADD COLUMN owner_attempts integer NOT NULL DEFAULT 0, ADD COLUMN owner_until timestamptz;
CREATE INDEX sessions_active ON sessions(active_at DESC) WHERE active_at IS NOT NULL;

-- Append-only history. Restoring the original is another revision.
CREATE TABLE material_edits (
  id bigserial PRIMARY KEY,
  editor bigint REFERENCES users(id) ON DELETE SET NULL,
  scope text NOT NULL,
  fingerprint text NOT NULL,
  original text NOT NULL,
  replacement text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX material_edits_latest ON material_edits(scope,fingerprint,id DESC);
