-- How often the site reminds of itself: the days of the week, a second reminder in the evening, letters.
ALTER TABLE bot_prefs
  ADD COLUMN days  smallint NOT NULL DEFAULT 127 CHECK (days BETWEEN 0 AND 127), -- bit 0 is Monday
  ADD COLUMN again boolean NOT NULL DEFAULT false,
  ADD COLUMN mail  boolean NOT NULL DEFAULT false;

-- Second reminders and letters already sent; the daily Telegram message has bot_daily.
CREATE TABLE reminders (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('again', 'mail')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, kind)
);
