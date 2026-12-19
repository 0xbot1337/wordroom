CREATE TABLE material_proposals (
  id bigserial PRIMARY KEY,
  editor bigint REFERENCES users(id) ON DELETE SET NULL,
  reviewer bigint REFERENCES users(id) ON DELETE SET NULL,
  scope text NOT NULL, fingerprint text NOT NULL, original text NOT NULL, replacement text NOT NULL,
  revision bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz, decision text CHECK(decision IN ('approved','rejected','withdrawn')),
  CHECK (editor <> reviewer)
);
CREATE UNIQUE INDEX one_pending_revision ON material_proposals(scope,fingerprint) WHERE decision IS NULL;
ALTER TABLE material_edits ADD COLUMN proposal bigint UNIQUE REFERENCES material_proposals(id);
