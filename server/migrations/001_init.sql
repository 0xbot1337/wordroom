-- Wordroom 2 — initial schema (ARCHITECTURE.md §6).
-- Applied inside one transaction by scripts/migrate.js.

-- pg_trgm (fuzzy word search) is optional: shared hosting often has no contrib extensions installed.
-- Without it the trigram indexes are skipped and /api/words/search falls back to prefix/substring matching.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_trgm is not available (%): fuzzy word search is disabled', SQLERRM;
END $$;

CREATE TABLE users (
  id                bigserial PRIMARY KEY,
  email             text UNIQUE, -- stored lower-cased by the API (normalizeEmail)
  password_hash     text,
  name              text NOT NULL DEFAULT '',
  telegram_id       bigint UNIQUE,
  telegram_username text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id           bigserial PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   bytea NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  user_agent   text,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE password_resets (
  token_hash bytea PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX password_resets_user_idx ON password_resets (user_id);

-- One global, monotonically increasing revision counter for every accepted sync write
-- (kv rows and reviews share it, so one cursor covers both).
CREATE SEQUENCE kv_rev_seq AS bigint;

CREATE TABLE kv (
  user_id    bigint  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        text    NOT NULL,
  value      jsonb,
  updated_at bigint  NOT NULL,            -- client clock, ms (last-writer-wins)
  deleted    boolean NOT NULL DEFAULT false,
  rev        bigint  NOT NULL DEFAULT nextval('kv_rev_seq'),
  PRIMARY KEY (user_id, key)
);
CREATE INDEX kv_user_rev_idx ON kv (user_id, rev);

CREATE TABLE reviews (
  user_id bigint   NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  k       text     NOT NULL,
  r       smallint NOT NULL CHECK (r BETWEEN 1 AND 4),
  t       bigint   NOT NULL,              -- client clock, ms
  mode    text,
  ms      integer,
  rev     bigint   NOT NULL DEFAULT nextval('kv_rev_seq'),
  PRIMARY KEY (user_id, k, t)
);
CREATE INDEX reviews_user_rev_idx ON reviews (user_id, rev);
CREATE INDEX reviews_user_t_idx ON reviews (user_id, t);

CREATE TABLE words (
  id      text PRIMARY KEY,
  en      text NOT NULL,
  level   text,
  pos     text,
  ru      text,
  ipa     text,
  rank    integer,
  topic   text,
  audio   text,
  ex      text,
  details jsonb
);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE INDEX words_en_trgm_idx ON words USING gin (en gin_trgm_ops);
    CREATE INDEX words_ru_trgm_idx ON words USING gin (ru gin_trgm_ops);
  END IF;
END $$;
CREATE INDEX words_en_lower_idx ON words (lower(en) text_pattern_ops);
