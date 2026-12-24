-- Personal cabinet: avatars, and the daily Telegram message (src/routes/profile.js, src/daily-bot.js).

-- 'set:<id>' is a built-in picture drawn by the web app (web/src/components/Avatar.jsx);
-- 'photo:<version>' is an uploaded one, stored in user_photos. NULL: the first letter of the name.
ALTER TABLE users ADD COLUMN avatar text CHECK (avatar ~ '^(set:[a-z]{2,20}|photo:[0-9a-f]{16})$');

CREATE TABLE user_photos (
  user_id    bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  type       text NOT NULL CHECK (type IN ('image/webp', 'image/jpeg')),
  bytes      bytea NOT NULL CHECK (octet_length(bytes) <= 61440),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- No row means the defaults: the message is on, at 17:00 Minsk time.
CREATE TABLE bot_prefs (
  user_id    bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  daily      boolean NOT NULL DEFAULT true,
  hour       smallint NOT NULL DEFAULT 17 CHECK (hour BETWEEN 0 AND 23),
  tz         text NOT NULL DEFAULT 'Europe/Minsk' CHECK (length(tz) <= 64),
  -- The Telegram chat that refused a message (the bot is blocked or was never started). Compared with
  -- users.telegram_id, so linking another Telegram account lifts it; so does /start.
  blocked_tg bigint
);

-- One row per learner and local day, inserted before the message is sent: whoever inserts it sends.
CREATE TABLE bot_daily (
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  state      text NOT NULL DEFAULT 'sending' CHECK (state IN ('sending', 'sent', 'failed', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
