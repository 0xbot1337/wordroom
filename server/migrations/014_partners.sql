-- Tutors who invite their own students and get a share of what those students pay (server/src/partners.js).
-- Nothing is paid out automatically: the balance is the rewards that are not cancelled minus the payouts the
-- owner has written down by hand.
CREATE TABLE partners (
  id          bigserial PRIMARY KEY,
  user_id     bigint UNIQUE REFERENCES users(id) ON DELETE SET NULL, -- NULL: the account is deleted, the money history stays
  code        text NOT NULL UNIQUE, -- the end of the invitation link
  name        text NOT NULL,        -- what invited students see
  about       text NOT NULL DEFAULT '',
  percent     integer NOT NULL CHECK (percent BETWEEN 1 AND 50),
  state       text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'active', 'blocked')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);

-- One inviter per account, for good.
CREATE TABLE referrals (
  user_id    bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  partner_id bigint NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  joined_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX referrals_partner ON referrals (partner_id);

CREATE TABLE partner_rewards (
  order_id     bigint PRIMARY KEY REFERENCES plus_orders(id), -- one reward per order
  partner_id   bigint NOT NULL REFERENCES partners(id),
  percent      integer NOT NULL, -- copied, so a new percent never changes old rewards
  amount       integer NOT NULL CHECK (amount >= 0), -- kopecks
  created_at   timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz -- the order was refunded or confirmed by mistake
);
CREATE INDEX partner_rewards_partner ON partner_rewards (partner_id, created_at DESC);

CREATE TABLE partner_payouts (
  id         bigserial PRIMARY KEY,
  partner_id bigint NOT NULL REFERENCES partners(id),
  amount     integer NOT NULL CHECK (amount > 0), -- kopecks
  note       text NOT NULL DEFAULT '',
  created_by bigint REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partner_payouts_partner ON partner_payouts (partner_id, created_at DESC);
