CREATE TABLE material_reports (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('fixed','rejected')),
  reviewed_at timestamptz,
  note text
);
CREATE INDEX material_reports_recent ON material_reports(user_id,created_at);
