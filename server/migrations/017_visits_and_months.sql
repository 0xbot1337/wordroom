-- Visits of signed-in learners for their own statistics: when, from what device and address. The address is erased
-- after 90 days, the visit after 400 (routes/visits.js, cleanupVisits).
CREATE TABLE visits (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  hits integer NOT NULL DEFAULT 1,
  ip text,
  device text NOT NULL DEFAULT '',
  os text NOT NULL DEFAULT '',
  browser text NOT NULL DEFAULT '',
  app text NOT NULL DEFAULT '',
  screen text NOT NULL DEFAULT '',
  lang text NOT NULL DEFAULT '',
  tz text NOT NULL DEFAULT ''
);
CREATE INDEX visits_user ON visits(user_id, started_at DESC);
CREATE INDEX visits_time ON visits(started_at);

-- Results of the month, sent on the 1st (src/monthly.js).
ALTER TABLE bot_prefs ADD COLUMN monthly boolean NOT NULL DEFAULT true;
CREATE TABLE monthly_reports (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month date NOT NULL,
  state text NOT NULL DEFAULT 'sending',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, month)
);
