// Subscription: plans, promo codes, orders, the ERIP notification and the owner's side of them.
// Periods and locks: ../payments/ledger.js, prices: ../plans.js, providers: ../payments/index.js.
import { randomInt } from 'node:crypto';
import { requireAuth } from '../auth/session.js';
import { withTransaction } from '../db.js';
import { ApiError, errors } from '../errors.js';
import { createLoginThrottle, rateLimitKey } from '../limits.js';
import { addReward, cancelReward } from '../partners.js';
import { createPayments } from '../payments/index.js';
import { addPeriod, lockAccount, readSubscription } from '../payments/ledger.js';
import { CURRENCY, PLAN_IDS, PLANS, planById } from '../plans.js';
import { ownerGate } from './admin.js';

// ------------------------------------------------------------------ promo codes

// No 0/O, 1/I/L. 12 characters of 31 = 59 bits: the limits below only have to stop noise.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 12;
const CODE = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);
// Letters that look the same on a Russian keyboard layout.
const LOOKALIKES = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X' };

/** Failed tries per hour: per account in the database, per IP in memory (addresses are never stored). */
export const PROMO_TRIES = { account: 10, ip: 50 };

export const newPromoCode = () => Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const formatPromoCode = (code) => code.replace(/(.{4})(?=.)/g, '$1-');
/** What was typed or pasted → the stored form, or null when it cannot be a code. */
export function normalizePromoCode(input) {
  const code = String(input)
    .toUpperCase()
    .replace(/[АВЕКМНРСТУХ]/g, (letter) => LOOKALIKES[letter])
    .replace(/[\s\p{Pd}]+/gu, '');
  return CODE.test(code) ? code : null;
}

// ------------------------------------------------------------------ errors and schemas

const invalidCode = () =>
  new ApiError(400, 'promo_invalid', 'Этот код не подходит: в нём опечатка, он уже использован или больше не действует.');
const alreadyForever = () => new ApiError(409, 'already_forever', 'У тебя уже бессрочная подписка, продлевать её не нужно.');
const paymentsOff = () =>
  new ApiError(503, 'payments_off', 'Оплата пока не открыта. Сейчас подписку можно включить промокодом.');
const changed = () => new ApiError(409, 'conflict', 'Заказ уже изменился. Обнови список.');
const noAccount = () => errors.notFound('Аккаунта с таким номером нет.');

const id = { type: 'string', pattern: '^[0-9]{1,18}$' };
const plan = { type: 'string', enum: PLAN_IDS };
const page = { type: 'integer', minimum: 0, maximum: 100_000, default: 0 };
const body = (properties, required = Object.keys(properties)) => ({
  body: { type: 'object', additionalProperties: false, required, properties },
});
const query = (properties) => ({ querystring: { type: 'object', properties } });

const ORDER_COLUMNS = 'number, plan, amount, currency, provider, pay_url, state, created_at, paid_at';
const MY_ORDERS = 20;
const PAGE = 30;
const BATCHES = 10;

/** @param {import('fastify').FastifyInstance} app */
export default async function plusRoutes(app) {
  const db = app.pg;
  const auth = requireAuth(app);
  const { gate } = ownerGate(app);
  const settings = app.config.payments;
  const payments = createPayments(settings, { fetchImpl: app.fetchImpl, log: app.log });
  const perMinute = { rateLimit: { max: app.config.rateLimit.auth, timeWindow: app.config.rateLimit.timeWindow } };
  const promoByIp = createLoginThrottle({ max: PROMO_TRIES.ip, windowMs: 60 * 60_000 });

  /** The learner's view of an order. `pay` (where to pay) only while it can be paid and there is something to pay for. */
  const orderView = (order, { forever = false } = {}) => ({
    number: order.number,
    plan: order.plan,
    amount: order.amount,
    currency: order.currency,
    state: order.state,
    createdAt: order.created_at,
    paidAt: order.paid_at,
    ...(order.state === 'pending' && payments?.name === order.provider && !forever
      ? { pay: { path: settings.servicePath, url: order.pay_url, manual: payments.manual } }
      : {}),
  });

  async function plusOf(userId, client = db) {
    const state = await readSubscription(client, userId);
    // An order the aggregator does not know yet (createInvoice failed) cannot be paid by its number: it stays out
    // of the list until the next try registers it.
    const { rows } = await client.query(
      `SELECT ${ORDER_COLUMNS} FROM plus_orders
        WHERE user_id = $1 AND (state <> 'pending' OR provider = 'manual' OR invoice IS NOT NULL)
        ORDER BY id DESC LIMIT ${MY_ORDERS}`,
      [userId],
    );
    return { ...state, orders: rows.map((order) => orderView(order, state)) };
  }

  app.get('/api/plans', async () => ({ currency: CURRENCY, payments: Boolean(payments), plans: PLANS }));

  app.get('/api/plus', { preParsing: auth }, async (request) => plusOf(request.user.id));

  // ---------------------------------------------------------------- promo codes: the learner

  /** Counts the try before the code is looked at, so parallel requests cannot get extra guesses. */
  async function countTry(userId) {
    const { rows: [row] } = await db.query(
      `INSERT INTO promo_attempts AS a (user_id) VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET
         tries = CASE WHEN a.started_at > now() - interval '1 hour' THEN a.tries + 1 ELSE 1 END,
         started_at = CASE WHEN a.started_at > now() - interval '1 hour' THEN a.started_at ELSE now() END
       RETURNING tries, ceil(extract(epoch FROM started_at + interval '1 hour' - now()))::int AS wait`,
      [userId],
    );
    return row.tries > PROMO_TRIES.account ? row.wait : 0;
  }

  /** @returns {Promise<object|null>} the new state, or null when the code does not fit, whatever the reason */
  const redeem = (userId, code) => withTransaction(db, async (client) => {
    if (!(await lockAccount(client, userId))) throw errors.unauthorized();
    // Before the code is looked up: the code is not spent, and the answer says nothing about it.
    if ((await readSubscription(client, userId)).forever) throw alreadyForever();
    // The row lock makes concurrent accounts take the last use one after another.
    const { rows: [promo] } = await client.query(
      `UPDATE promo_codes c SET used = c.used + 1 FROM promo_batches b
        WHERE b.id = c.batch_id AND c.code = $1 AND c.disabled_at IS NULL AND c.used < b.uses
          AND (b.expires_at IS NULL OR b.expires_at > now())
          AND NOT EXISTS (SELECT 1 FROM plus_periods p WHERE p.promo_id = c.id AND p.user_id = $2)
        RETURNING c.id, b.plan, b.months`,
      [code, userId],
    );
    if (!promo) {
      const mine = await client.query(
        'SELECT 1 FROM plus_periods p JOIN promo_codes c ON c.id = p.promo_id WHERE c.code = $1 AND p.user_id = $2',
        [code, userId],
      );
      if (mine.rowCount) throw new ApiError(409, 'promo_repeat', 'Ты уже активировал этот код. Один код работает один раз.');
      return null;
    }
    await addPeriod(client, { userId, plan: promo.plan, months: promo.months, promoId: promo.id });
    return plusOf(userId, client);
  });

  app.post(
    '/api/plus/promo',
    { preParsing: auth, bodyLimit: 1024, config: perMinute, schema: body({ code: { type: 'string', maxLength: 60 } }) },
    async (request, reply) => {
      const userId = request.user.id;
      const ip = rateLimitKey(request.ip);
      const wait = promoByIp.blockedFor(ip) || (await countTry(userId));
      if (wait) {
        reply.header('retry-after', String(wait));
        throw new ApiError(429, 'too_many_attempts', 'Слишком много попыток. Проверь код и попробуй снова через час.');
      }
      const state = await redeem(userId, normalizePromoCode(request.body.code));
      if (!state) {
        promoByIp.fail(ip);
        throw invalidCode();
      }
      await db.query('UPDATE promo_attempts SET tries = tries - 1 WHERE user_id = $1 AND tries > 0', [userId]);
      return state;
    },
  );

  // ---------------------------------------------------------------- orders: the learner

  const newOrder = async (client, userId, chosen) => {
    for (;;) {
      const number = String(randomInt(1_000_000_000, 10_000_000_000));
      const { rows: [order] } = await client.query(
        `INSERT INTO plus_orders (number, user_id, plan, months, amount, currency, provider)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (number) DO NOTHING RETURNING id, invoice, ${ORDER_COLUMNS}`,
        [number, userId, chosen.id, chosen.months, chosen.price, CURRENCY, payments.name],
      );
      if (order) return order;
    }
  };

  app.post(
    '/api/plus/orders',
    { preParsing: auth, bodyLimit: 1024, config: perMinute, schema: body({ plan }) },
    async (request) => {
      if (!payments) throw paymentsOff();
      const userId = request.user.id;
      const chosen = planById(request.body.plan);
      let order = await withTransaction(db, async (client) => {
        if (!(await lockAccount(client, userId))) throw errors.unauthorized();
        if ((await readSubscription(client, userId)).forever) throw alreadyForever();
        // A second click gets the same order, so nobody pays two numbers for one purchase.
        const { rows: [open] } = await client.query(
          `SELECT id, invoice, ${ORDER_COLUMNS} FROM plus_orders
            WHERE user_id = $1 AND plan = $2 AND state = 'pending' AND amount = $3 AND currency = $4 AND provider = $5
            ORDER BY id DESC LIMIT 1`,
          [userId, chosen.id, chosen.price, CURRENCY, payments.name],
        );
        return open ?? newOrder(client, userId, chosen);
      });
      if (!payments.manual && !order.invoice) {
        let made;
        try {
          made = await payments.createInvoice({ number: order.number, amount: order.amount, currency: order.currency, plan: order.plan });
        } catch (err) {
          request.log.error({ err: { message: err.message } }, 'invoice was not created');
          throw new ApiError(502, 'payment_failed', 'Платёжная система не ответила. Попробуй ещё раз через минуту.');
        }
        ({ rows: [order] } = await db.query(
          `UPDATE plus_orders SET invoice = $2, pay_url = $3 WHERE id = $1 RETURNING ${ORDER_COLUMNS}`,
          [order.id, made.invoice, made.url],
        ));
      }
      return orderView(order);
    },
  );

  // ---------------------------------------------------------------- activation of an order

  /** Locks the order's account and then the order (every writer uses this order, so they cannot deadlock). */
  async function lockOrder(client, column, value) {
    const { rows: [seen] } = await client.query(`SELECT user_id FROM plus_orders WHERE ${column} = $1`, [value]);
    if (!seen) return null;
    if (seen.user_id) await lockAccount(client, seen.user_id);
    const { rows: [order] } = await client.query(`SELECT * FROM plus_orders WHERE ${column} = $1 FOR UPDATE`, [value]);
    // Merged into another account between the two reads: the caller tries again.
    if (order.user_id && order.user_id !== seen.user_id) throw new ApiError(503, 'unavailable', 'Заказ занят. Попробуй ещё раз.');
    return order;
  }

  async function activate(client, order, by = null) {
    await client.query("UPDATE plus_orders SET state = 'paid', paid_at = now(), decided_by = $2 WHERE id = $1", [order.id, by]);
    await addPeriod(client, { userId: order.user_id, plan: order.plan, months: order.months, orderId: order.id, by });
    await addReward(client, order);
  }

  /**
   * Applies a verified payment once. The money has arrived, so an order cancelled before it was paid is activated
   * too; whatever does not match an order is kept for the owner instead of being activated.
   */
  const settle = (payment) => withTransaction(db, async (client) => {
    const key = [payments.name, payment.paymentId];
    await client.query(
      `INSERT INTO plus_payments (provider, payment_id, order_number, amount, currency, result)
       VALUES ($1, $2, $3, $4, $5, 'unknown_order') ON CONFLICT (provider, payment_id) DO NOTHING`,
      [...key, payment.number, payment.amount, payment.currency],
    );
    const { rows: [seen] } = await client.query(
      'SELECT result FROM plus_payments WHERE provider = $1 AND payment_id = $2 FOR UPDATE',
      key,
    );
    if (seen.result === 'applied' || seen.result === 'already_paid') return seen.result;
    const order = await lockOrder(client, 'number', payment.number);
    let result = 'applied';
    if (!order) result = 'unknown_order';
    else if (order.amount !== payment.amount || order.currency !== payment.currency) result = 'mismatch';
    else if (order.paid_at) result = 'already_paid';
    else if (!order.user_id) result = 'no_account';
    else await activate(client, order);
    await client.query(
      `UPDATE plus_payments SET result = $3, order_number = $4, amount = $5, currency = $6
        WHERE provider = $1 AND payment_id = $2`,
      [...key, result, payment.number, payment.amount, payment.currency],
    );
    return result;
  });

  // The aggregator decides the content type, so this scope takes any body as untouched bytes (the signature covers
  // them). It carries no session: the signature is the only credential.
  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (request, raw, done) => {
      request.rawBody = raw;
      done(null, undefined);
    });
    scope.decorateRequest('rawBody', null);
    scope.post(
      '/api/payments/erip/notify',
      // One sender with a few addresses: more than the usual limit, but not endless.
      { bodyLimit: 16 * 1024, config: { rateLimit: { max: 600, timeWindow: '1 minute' } } },
      async (request) => {
        if (!payments?.parseNotification) throw paymentsOff();
        let payment;
        try {
          payment = payments.parseNotification({ raw: request.rawBody ?? Buffer.alloc(0), headers: request.headers });
        } catch (err) {
          request.log.warn({ code: err.code }, 'payment notification refused');
          if (err.code === 'bad_signature') throw new ApiError(401, 'bad_signature', 'Подпись уведомления неверна.');
          if (err.code === 'bad_notification') throw errors.invalid('Уведомление не разобрано.');
          throw err;
        }
        if (payment.paid) {
          const result = await settle(payment);
          if (result !== 'applied') request.log.warn({ result, order: payment.number }, 'payment needs the owner');
          if (result === 'unknown_order') throw errors.notFound('Заказа с таким номером нет.');
          if (result === 'mismatch') throw new ApiError(409, 'payment_mismatch', 'Сумма или валюта не совпадает с заказом.');
        }
        return payments.reply;
      },
    );
  });

  // ---------------------------------------------------------------- the owner: promo codes

  const admin = { ...gate, bodyLimit: 4096 };

  app.get('/api/admin/plus/promo', { ...admin, schema: query({ page }) }, async (request) => {
    const { rows } = await db.query(
      `SELECT b.id, b.plan, b.uses, b.expires_at AS expires, b.note, b.created_at AS created,
              (b.expires_at IS NOT NULL AND b.expires_at <= now()) AS expired,
              (SELECT json_agg(json_build_object('id', c.id, 'code', c.code, 'used', c.used, 'disabled', c.disabled_at IS NOT NULL,
                 'accounts', (SELECT coalesce(json_agg(x.user_id), '[]') FROM
                   (SELECT p.user_id FROM plus_periods p WHERE p.promo_id = c.id ORDER BY p.id DESC LIMIT 20) x)) ORDER BY c.id)
                 FROM promo_codes c WHERE c.batch_id = b.id) AS codes
         FROM promo_batches b ORDER BY b.id DESC LIMIT $1 OFFSET $2`,
      [BATCHES + 1, request.query.page * BATCHES],
    );
    const batches = rows.slice(0, BATCHES).map((batch) => ({
      ...batch,
      codes: (batch.codes ?? []).map((c) => ({ ...c, code: formatPromoCode(c.code) })),
    }));
    return { batches, more: rows.length > BATCHES };
  });

  app.post(
    '/api/admin/plus/promo',
    {
      ...admin,
      schema: body({
        plan,
        count: { type: 'integer', minimum: 1, maximum: 200 },
        uses: { type: 'integer', minimum: 1, maximum: 1000 },
        expires: { type: ['string', 'null'], maxLength: 40 },
        note: { type: 'string', maxLength: 200 },
      }, ['plan', 'count', 'uses']),
    },
    async (request) => {
      const { count, uses, expires = null, note = '' } = request.body;
      const chosen = planById(request.body.plan);
      const until = expires ? new Date(expires) : null;
      if (until && !(until.getTime() > Date.now() && until.getUTCFullYear() < 2100)) {
        throw errors.invalid('Срок действия кодов должен быть в будущем.');
      }
      return withTransaction(db, async (client) => {
        const { rows: [batch] } = await client.query(
          `INSERT INTO promo_batches (plan, months, uses, expires_at, note, created_by)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [chosen.id, chosen.months, uses, until, note.trim(), request.user.id],
        );
        const codes = [];
        while (codes.length < count) {
          const { rows } = await client.query(
            `INSERT INTO promo_codes (batch_id, code) SELECT $1, unnest($2::text[])
             ON CONFLICT (code) DO NOTHING RETURNING code`,
            [batch.id, Array.from({ length: count - codes.length }, newPromoCode)],
          );
          codes.push(...rows.map((row) => formatPromoCode(row.code)));
        }
        return { batch: batch.id, codes };
      });
    },
  );

  // One code or a whole batch. Periods that were already activated stay.
  app.post(
    '/api/admin/plus/promo/disable',
    { ...admin, schema: body({ code: id, batch: id }, []) },
    async (request) => {
      const { code, batch } = request.body;
      if (Boolean(code) === Boolean(batch)) throw errors.invalid('Укажи код или партию.');
      const { rowCount } = await db.query(
        `UPDATE promo_codes SET disabled_at = coalesce(disabled_at, now()) WHERE ${code ? 'id' : 'batch_id'} = $1`,
        [code ?? batch],
      );
      if (!rowCount) throw errors.notFound('Такого кода нет.');
      return { ok: true };
    },
  );

  // ---------------------------------------------------------------- the owner: orders

  app.get(
    '/api/admin/plus/orders',
    {
      ...admin,
      schema: query({ page, state: { type: 'string', enum: ['pending', 'paid', 'cancelled'], default: 'pending' } }),
    },
    async (request) => {
      const { rows } = await db.query(
        `SELECT o.id, o.number, o.plan, o.amount, o.currency, o.state, o.created_at AS created, o.paid_at AS paid,
                o.user_id AS account, u.name, u.email
           FROM plus_orders o LEFT JOIN users u ON u.id = o.user_id
          WHERE o.state = $1 ORDER BY o.id DESC LIMIT $2 OFFSET $3`,
        [request.query.state, PAGE + 1, request.query.page * PAGE],
      );
      const problems = await db.query(
        `SELECT payment_id AS payment, order_number AS number, amount, currency, result, created_at AS created
           FROM plus_payments WHERE result <> 'applied' ORDER BY created_at DESC LIMIT 20`,
      );
      return { orders: rows.slice(0, PAGE), more: rows.length > PAGE, problems: problems.rows };
    },
  );

  app.post(
    '/api/admin/plus/orders',
    { ...admin, schema: body({ id, action: { type: 'string', enum: ['confirm', 'cancel'] } }) },
    async (request) => withTransaction(db, async (client) => {
      const order = await lockOrder(client, 'id', request.body.id);
      if (!order) throw errors.notFound('Такого заказа нет.');
      if (request.body.action === 'confirm') {
        if (order.paid_at) throw changed();
        if (!order.user_id) throw new ApiError(409, 'no_account', 'Аккаунт этого заказа удалён, включать подписку некому.');
        await activate(client, order, request.user.id);
        return { state: 'paid' };
      }
      if (order.state === 'cancelled') throw changed();
      // A paid order is cancelled after a refund or a mistake: its period goes, later ones move up.
      await client.query("UPDATE plus_orders SET state = 'cancelled', decided_by = $2 WHERE id = $1", [order.id, request.user.id]);
      await client.query('UPDATE plus_periods SET revoked_at = now() WHERE order_id = $1 AND revoked_at IS NULL', [order.id]);
      await cancelReward(client, order.id);
      return { state: 'cancelled' };
    }),
  );

  // ---------------------------------------------------------------- the owner: one account

  async function accountView(client, userId) {
    const { rows: [user] } = await client.query('SELECT id, name, email FROM users WHERE id = $1', [userId]);
    if (!user) throw noAccount();
    const { rows: periods } = await client.query(
      `SELECT p.plan, p.source, p.granted_at AS granted, p.revoked_at AS revoked, c.code, o.number
         FROM plus_periods p LEFT JOIN promo_codes c ON c.id = p.promo_id LEFT JOIN plus_orders o ON o.id = p.order_id
        WHERE p.user_id = $1 ORDER BY p.granted_at DESC, p.id DESC LIMIT 50`,
      [userId],
    );
    return {
      ...user,
      ...(await readSubscription(client, userId)),
      periods: periods.map((p) => ({ ...p, code: p.code && formatPromoCode(p.code) })),
    };
  }

  app.get('/api/admin/plus/account', { ...admin, schema: { querystring: body({ id }).body } }, async (request) =>
    accountView(db, request.query.id));

  app.post('/api/admin/plus/grant', { ...admin, schema: body({ account: id, plan }) }, async (request) =>
    withTransaction(db, async (client) => {
      const { account } = request.body;
      if (!(await lockAccount(client, account))) throw noAccount();
      if ((await readSubscription(client, account)).forever) {
        throw new ApiError(409, 'already_forever', 'У этого аккаунта уже бессрочная подписка.');
      }
      const chosen = planById(request.body.plan);
      await addPeriod(client, { userId: account, plan: chosen.id, months: chosen.months, by: request.user.id });
      return accountView(client, account);
    }));

  app.post('/api/admin/plus/revoke', { ...admin, schema: body({ account: id }) }, async (request) =>
    withTransaction(db, async (client) => {
      const { account } = request.body;
      if (!(await lockAccount(client, account))) throw noAccount();
      await client.query('UPDATE plus_periods SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [account]);
      return accountView(client, account);
    }));
}
