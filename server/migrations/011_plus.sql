-- Paid subscription: promo codes, orders and the periods they add (server/src/plans.js, server/src/payments/*).
-- `months` is copied from the plan when a batch, an order or a period is made (NULL = forever), so a later change
-- of the price list never changes what somebody already has. The end date is not stored: it is computed from the
-- periods that are not revoked (subscription() in server/src/plans.js).

CREATE TABLE promo_batches (
  id         bigserial PRIMARY KEY,
  plan       text NOT NULL,
  months     integer CHECK (months > 0),
  uses       integer NOT NULL CHECK (uses BETWEEN 1 AND 1000), -- accounts that may use each code
  expires_at timestamptz,
  note       text NOT NULL DEFAULT '',
  created_by bigint REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE promo_codes (
  id          bigserial PRIMARY KEY,
  batch_id    bigint NOT NULL REFERENCES promo_batches(id) ON DELETE CASCADE,
  code        text NOT NULL UNIQUE, -- without dashes
  used        integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  disabled_at timestamptz
);
CREATE INDEX promo_codes_batch ON promo_codes (batch_id);

-- Tries of the current hour per account. In the database, because the hosting stops an idle process.
CREATE TABLE promo_attempts (
  user_id    bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tries      integer NOT NULL DEFAULT 1,
  started_at timestamptz NOT NULL DEFAULT now()
);

-- An order outlives a deleted account (without a link to it): the owner still has to reconcile the money.
CREATE TABLE plus_orders (
  id         bigserial PRIMARY KEY,
  number     text NOT NULL UNIQUE, -- what the learner types in ERIP
  user_id    bigint REFERENCES users(id) ON DELETE SET NULL,
  plan       text NOT NULL,
  months     integer CHECK (months > 0),
  amount     integer NOT NULL CHECK (amount > 0), -- kopecks
  currency   text NOT NULL,
  provider   text NOT NULL,
  invoice    text, -- id of the invoice at the provider
  pay_url    text,
  state      text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'paid', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at    timestamptz,
  decided_by bigint REFERENCES users(id) ON DELETE SET NULL, -- the owner, when confirmed or cancelled by hand
  CHECK (state <> 'paid' OR paid_at IS NOT NULL)
);
CREATE INDEX plus_orders_user ON plus_orders (user_id, id DESC);
CREATE INDEX plus_orders_state ON plus_orders (state, id DESC);

CREATE TABLE plus_periods (
  id         bigserial PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan       text NOT NULL,
  months     integer CHECK (months > 0),
  source     text NOT NULL CHECK (source IN ('promo', 'order', 'grant')),
  promo_id   bigint REFERENCES promo_codes(id),
  order_id   bigint UNIQUE REFERENCES plus_orders(id), -- an order is activated once
  granted_by bigint REFERENCES users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  UNIQUE (promo_id, user_id), -- a code works once per account
  CHECK ((source = 'promo') = (promo_id IS NOT NULL) AND (source = 'order') = (order_id IS NOT NULL))
);
CREATE INDEX plus_periods_user ON plus_periods (user_id, granted_at);

-- Every signed "paid" notification once. Anything but 'applied' is shown to the owner.
CREATE TABLE plus_payments (
  provider     text NOT NULL,
  payment_id   text NOT NULL,
  order_number text NOT NULL,
  amount       bigint NOT NULL,
  currency     text NOT NULL,
  result       text NOT NULL CHECK (result IN ('applied', 'already_paid', 'unknown_order', 'mismatch', 'no_account')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, payment_id)
);
CREATE INDEX plus_payments_problems ON plus_payments (created_at DESC) WHERE result <> 'applied';
