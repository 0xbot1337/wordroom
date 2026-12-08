-- Email verification: users.email_verified_at plus one-time confirmation links (like password_resets).
-- Existing accounts start unverified; a password reset (which proves the mailbox) also verifies.
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;

CREATE TABLE email_verifications (
  token_hash bytea PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email      text NOT NULL, -- the address the link was sent to; the link is void if the account's email changed
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX email_verifications_user_idx ON email_verifications (user_id);
