-- Proven sign-ups and linked identities:
--  - email_codes: 6-digit codes mailed before an account is created (purpose 'register') or before an
--    address is added to a signed-in account (purpose 'link'). An account never exists with an unproven address.
--  - tg_codes: sign-in / linking through the bot. The site creates a request (random id, only its hash is
--    stored), the learner opens t.me/<bot>?start=<purpose>_<id>, the bot answers with a 6-digit code bound to
--    that Telegram user, and the learner types the code on the site.
--  - users.google_sub: Google account (OpenID `sub`) linked to the user.
ALTER TABLE users ADD COLUMN google_sub text UNIQUE;

CREATE TABLE email_codes (
  id         bigserial PRIMARY KEY,
  purpose    text NOT NULL CHECK (purpose IN ('register', 'link')),
  email      text NOT NULL,
  user_id    bigint REFERENCES users(id) ON DELETE CASCADE, -- 'link': the account the address is added to
  code_hash  bytea NOT NULL,
  attempts   smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX email_codes_email_idx ON email_codes (email, created_at);

CREATE TABLE tg_codes (
  id_hash           bytea PRIMARY KEY,
  purpose           text NOT NULL CHECK (purpose IN ('login', 'link')),
  user_id           bigint REFERENCES users(id) ON DELETE CASCADE, -- 'link': the account to attach Telegram to
  telegram_id       bigint,
  telegram_username text,
  telegram_name     text,
  code_hash         bytea,
  attempts          smallint NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  used_at           timestamptz
);
