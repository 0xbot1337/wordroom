// Subscription: plans and periods, promo codes, orders, ERIP notifications, the owner's side.
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { mergeAccounts } from '../src/auth/merge.js';
import { loadConfig } from '../src/config.js';
import { withTransaction } from '../src/db.js';
import { adapter as contractAdapter } from '../src/payments/adapter.js';
import { sameSignature } from '../src/payments/erip.js';
import { createPayments } from '../src/payments/index.js';
import { kopecks } from '../src/payments/money.js';
import { addMonths, PLANS, subscription } from '../src/plans.js';
import { formatPromoCode, newPromoCode, normalizePromoCode, PROMO_TRIES } from '../src/routes/plus.js';
import { bearer, makeApp, register, setupTestDb, uniqueEmail } from './helpers.js';

const at = (iso) => new Date(iso);
const period = (plan, months, granted) => ({ plan, months, granted_at: at(granted) });

describe('plans and periods', () => {
  test('the price list', () => {
    assert.deepEqual(PLANS.map((p) => [p.months, p.price, p.oldPrice]), [
      [1, 1500, 4500], [3, 3900, 13500], [6, 6900, 27000], [12, 11900, 54000], [null, 24900, null],
    ]);
  });

  test('calendar months keep the day and never spill over', () => {
    assert.equal(addMonths(at('2026-01-31T10:00:00Z'), 1).toISOString(), '2026-02-28T10:00:00.000Z');
    assert.equal(addMonths(at('2027-11-30T00:00:00Z'), 3).toISOString(), '2028-02-29T00:00:00.000Z');
    assert.equal(addMonths(at('2026-12-24T00:00:00Z'), 12).toISOString(), '2027-12-24T00:00:00.000Z');
  });

  test('a new period starts at the end of the current one, or now after a break', () => {
    const now = at('2026-02-10T00:00:00Z');
    const stacked = [period('month', 1, '2026-01-31T00:00:00Z'), period('months3', 3, '2026-02-01T00:00:00Z')];
    assert.deepEqual(subscription(stacked, now), { active: true, plan: 'month', until: at('2026-05-31T00:00:00Z'), forever: false });
    assert.equal(subscription(stacked, at('2026-03-10T00:00:00Z')).plan, 'months3');
    const gap = [period('month', 1, '2025-01-01T00:00:00Z'), period('month', 1, '2026-02-05T00:00:00Z')];
    assert.equal(subscription(gap, now).until.toISOString(), '2026-03-05T00:00:00.000Z');
    const ended = subscription(gap.slice(0, 1), now);
    assert.deepEqual([ended.active, ended.plan, ended.until.toISOString()], [false, null, '2025-02-01T00:00:00.000Z']);
    assert.deepEqual(subscription([], now), { active: false, plan: null, until: null, forever: false });
    const ahead = [period('month', 1, '2026-02-10T00:00:02Z')];
    assert.equal(subscription(ahead, now).plan, 'month', 'the database clock is two seconds ahead');
  });

  test('forever wins whatever came before or after it', () => {
    const list = [period('forever', null, '2026-01-01T00:00:00Z'), period('month', 1, '2026-01-02T00:00:00Z')];
    for (const periods of [list, [...list].reverse()]) {
      assert.deepEqual(subscription(periods, at('2030-01-01T00:00:00Z')), { active: true, plan: 'forever', until: null, forever: true });
    }
  });
});

describe('payment building blocks', () => {
  test('money is parsed exactly', () => {
    assert.deepEqual(['39', '39.5', '39,00', ' 11.05 ', 119].map(kopecks), [3900, 3950, 3900, 1105, 11900]);
    assert.deepEqual(['', '-1', '1.005', '1e3', 'NaN', null, '1 000'].map(kopecks), Array(7).fill(null));
  });

  test('signatures: only equal, long enough buffers match', () => {
    const a = createHash('sha256').update('a').digest();
    assert.equal(sameSignature(a, Buffer.from(a)), true);
    assert.equal(sameSignature(a.subarray(0, 31), a), false);
    assert.equal(sameSignature(Buffer.alloc(0), Buffer.alloc(0)), false);
    assert.equal(sameSignature(undefined, a), false);
    assert.equal(sameSignature(a, undefined), false);
  });

  test('promo codes: format and what people type', () => {
    const code = newPromoCode();
    assert.match(code, /^[2-9A-HJKMNP-Z]{12}$/);
    assert.equal(normalizePromoCode(formatPromoCode(code)), code);
    assert.equal(normalizePromoCode(' аbcd – ехкм 2345 '), 'ABCDEXKM2345', 'Cyrillic lookalikes, spaces and dashes');
    for (const bad of ['', 'ABCD', 'ABCDEXKM234O', 'ABCD-EXKM-2345-6', "' OR 1=1 --"]) assert.equal(normalizePromoCode(bad), null);
  });

  test('settings decide the provider; anything incomplete leaves payments off', () => {
    const made = (env, extra) => createPayments({ ...loadConfig({ ...env }).payments, ...extra });
    assert.equal(made({}), null);
    assert.equal(made({ ERIP_SERVICE_PATH: 'ЕРИП > Wordroom' }).name, 'manual');
    assert.equal(made({ ERIP_PROVIDER: 'manual' }), null);
    assert.equal(made({ ERIP_PROVIDER: 'other', ERIP_SERVICE_PATH: 'x' }), null);
    assert.equal(contractAdapter.ready, false, 'no contract yet');
    assert.equal(made({ ERIP_PROVIDER: 'aggregator', ERIP_NOTIFY_SECRET: 'x' }), null);
    assert.equal(made({ ERIP_PROVIDER: 'aggregator' }, { adapter: { ready: true } }), null, 'no secret');
    assert.equal(made({ ERIP_PROVIDER: 'aggregator', ERIP_NOTIFY_SECRET: 'x' }, { adapter: { ready: true } }).name, 'erip');
  });
});

const db = await setupTestDb();
const SECRET = 'notify-secret-for-tests';
const sign = (text) => createHmac('sha256', SECRET).update(text).digest('hex');

/** A made-up wire format (`a=1&b=2` + X-Test-Signature): the real one belongs to payments/adapter.js. */
const invoices = [];
let invoiceFails = false;
let invoiceId = (order) => `inv-${order.number}`;
const testAdapter = {
  ready: true,
  async createInvoice(order) {
    if (invoiceFails) throw new Error('down');
    invoices.push(order);
    return { invoice: invoiceId(order), url: `https://pay.example/${order.number}` };
  },
  signature: ({ raw, headers }, { notifySecret }) => ({
    given: Buffer.from(headers['x-test-signature'], 'hex'),
    expected: createHmac('sha256', notifySecret).update(raw).digest(),
  }),
  readNotification({ raw }) {
    const data = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
    return { paid: data.status === 'paid', number: data.order, amount: kopecks(data.sum), currency: data.currency, paymentId: data.payment };
  },
  reply: { accepted: 1 },
};

describe('subscription API', { skip: db.skip }, () => {
  const mails = [];
  const ownerEmail = uniqueEmail('owner');
  const testOwnerDigest = createHash('sha256').update(ownerEmail).digest('hex');
  const options = { testOwnerDigest, onMail: (mail) => mails.push(mail) };
  const PATH = 'Система «Расчёт» (ЕРИП) > Образование > Wordroom';
  let off; // no payment settings
  let manual;
  let auto;
  let owner;

  before(async () => {
    off = await makeApp(db, options);
    manual = await makeApp(db, { ...options, env: { ERIP_SERVICE_PATH: PATH } });
    auto = await makeApp(db, {
      ...options,
      config: { payments: { provider: 'aggregator', servicePath: PATH, notifySecret: SECRET, adapter: testAdapter } },
    });
    owner = await register(off, { email: ownerEmail });
  });
  after(async () => {
    for (const app of [off, manual, auto]) await app?.close();
    await db.teardown();
  });

  const call = (app, path, user, payload, extra = {}) => app.inject({
    method: payload ? 'POST' : 'GET',
    url: `/api/${path}`,
    headers: user ? bearer(user.token) : {},
    payload,
    ...extra,
  });
  async function ok(...args) {
    const res = await call(...args);
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  }
  async function refused(status, code, ...args) {
    const res = await call(...args);
    assert.equal(res.statusCode, status, res.body);
    assert.equal(res.json().error.code, code);
    return res;
  }
  const admin = (path, payload, app = off) => ok(app, `admin/plus/${path}`, owner, payload);
  const codesOf = async (plan, fields = {}) => (await admin('promo', { plan, count: 1, uses: 1, ...fields })).codes;
  const monthsFromNow = (iso, months) => {
    const difference = Math.abs(new Date(iso) - addMonths(new Date(), months));
    assert.ok(difference < 60_000, `${iso} is not ${months} months from now`);
  };

  test('the panel needs the owner and the mailed code', async () => {
    const learner = await register(off);
    const routes = [['promo'], ['orders'], ['account?id=1'], ['promo', { plan: 'month', count: 1, uses: 1 }],
      ['promo/disable', { code: '1' }], ['orders', { id: '1', action: 'confirm' }], ['grant', { account: '1', plan: 'month' }], ['revoke', { account: '1' }]];
    for (const [path, payload] of routes) {
      assert.equal((await call(off, `admin/plus/${path}`, null, payload)).statusCode, 401, path);
      await refused(403, 'admin_required', off, `admin/plus/${path}`, learner, payload);
      await refused(403, 'admin_required', off, `admin/plus/${path}`, owner, payload);
    }
    await ok(off, 'admin/code', owner, {});
    await ok(off, 'admin/verify', owner, { code: mails.findLast((mail) => mail.to === ownerEmail && mail.code).code });
    assert.deepEqual((await admin('promo')).batches, []);
  });

  test('public prices; without settings payments are off and everything else works', async () => {
    const list = await ok(off, 'plans');
    assert.equal(list.currency, 'BYN');
    assert.equal(list.payments, false);
    assert.deepEqual(list.plans[1], { id: 'months3', title: '3 месяца', months: 3, price: 3900, oldPrice: 13500 });
    assert.equal((await ok(manual, 'plans')).payments, true);
    const learner = await register(off);
    assert.equal((await call(off, 'plus')).statusCode, 401);
    assert.deepEqual(await ok(off, 'plus', learner), { active: false, plan: null, until: null, forever: false, orders: [] });
    assert.equal((await call(off, 'plus/orders', null, { plan: 'month' })).statusCode, 401);
    await refused(503, 'payments_off', off, 'plus/orders', learner, { plan: 'month' });
    await refused(503, 'payments_off', off, 'payments/erip/notify', null, { any: 1 });
    await refused(503, 'payments_off', manual, 'payments/erip/notify', null, { any: 1 });
  });

  test('a code adds its months to the end of the subscription, once per account', async () => {
    const learner = await register(off);
    const [first] = await codesOf('month');
    const [second] = await codesOf('months3', { uses: 2 });
    assert.match(first, /^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    assert.equal((await call(off, 'plus/promo', null, { code: first })).statusCode, 401);
    let state = await ok(off, 'plus/promo', learner, { code: ` ${first.toLowerCase().replaceAll('-', ' ')} ` });
    assert.deepEqual([state.active, state.plan, state.forever, state.orders], [true, 'month', false, []]);
    monthsFromNow(state.until, 1);
    state = await ok(off, 'plus/promo', learner, { code: second });
    monthsFromNow(state.until, 4);
    await refused(409, 'promo_repeat', off, 'plus/promo', learner, { code: second });
    assert.deepEqual(await ok(off, 'plus', learner), state, 'a repeated code changes nothing');
    const [batch] = (await admin('promo')).batches;
    assert.deepEqual([batch.plan, batch.uses, batch.codes[0].code, batch.codes[0].used, batch.codes[0].accounts],
      ['months3', 2, second, 1, [learner.user.id]]);
  });

  test('unknown, used up, expired, disabled and malformed codes give the same answer', async () => {
    const learner = await register(off);
    const [used] = await codesOf('month');
    await ok(off, 'plus/promo', await register(off), { code: used });
    const [expired] = await codesOf('month', { expires: new Date(Date.now() + 60_000).toISOString() });
    await db.pool.query("UPDATE promo_batches SET expires_at = now() - interval '1 second' WHERE expires_at IS NOT NULL");
    const [disabled] = await codesOf('month');
    const { batches } = await admin('promo');
    await admin('promo/disable', { code: String(batches[0].codes[0].id) });
    const bodies = [];
    for (const code of [formatPromoCode(newPromoCode()), used, expired, disabled, 'нет такого']) {
      const res = await refused(400, 'promo_invalid', off, 'plus/promo', learner, { code });
      bodies.push(res.body);
    }
    assert.equal(new Set(bodies).size, 1);
    assert.equal((await ok(off, 'plus', learner)).active, false);
  });

  test('a disabled batch stops working, activated periods stay', async () => {
    const learner = await register(off);
    const [a, b] = await codesOf('year', { count: 2, note: 'Осень' });
    await ok(off, 'plus/promo', learner, { code: a });
    const [batch] = (await admin('promo')).batches;
    assert.equal(batch.note, 'Осень');
    await admin('promo/disable', { batch: String(batch.id) });
    await refused(400, 'promo_invalid', off, 'plus/promo', await register(off), { code: b });
    assert.equal((await ok(off, 'plus', learner)).active, true);
    await refused(400, 'invalid_request', off, 'admin/plus/promo/disable', owner, {});
    await refused(404, 'not_found', off, 'admin/plus/promo/disable', owner, { code: '999999' });
  });

  test('batch limits', async () => {
    const fine = { plan: 'month', count: 1, uses: 1 };
    for (const wrong of [{ plan: 'week' }, { count: 0 }, { count: 201 }, { uses: 0 }, { uses: 1001 }, { note: 'x'.repeat(201) },
      { expires: '2020-01-01T00:00:00Z' }, { expires: 'завтра' }]) {
      await refused(400, 'invalid_request', off, 'admin/plus/promo', owner, { ...fine, ...wrong });
    }
    const { codes } = await admin('promo', { ...fine, count: 200 });
    assert.equal(new Set(codes).size, 200);
  });

  test('parallel requests cannot use a code twice or beyond its uses', async () => {
    const one = await register(off);
    const [single] = await codesOf('month', { uses: 5 });
    const same = await Promise.all(Array.from({ length: 6 }, () => call(off, 'plus/promo', one, { code: single })));
    assert.deepEqual(same.map((r) => r.statusCode).sort(), [200, 409, 409, 409, 409, 409]);
    monthsFromNow((await ok(off, 'plus', one)).until, 1);

    const [limited] = await codesOf('month', { uses: 2 });
    const users = await Promise.all(Array.from({ length: 5 }, () => register(off)));
    const many = await Promise.all(users.map((user) => call(off, 'plus/promo', user, { code: limited })));
    assert.deepEqual(many.map((r) => r.statusCode).sort(), [200, 200, 400, 400, 400]);

    const both = await register(off);
    const codes = await codesOf('month', { count: 4 });
    await Promise.all(codes.map((code) => ok(off, 'plus/promo', both, { code })));
    monthsFromNow((await ok(off, 'plus', both)).until, 4);
  });

  test('guessing is stopped per account (across restarts) and per address', async () => {
    const learner = await register(off);
    const [good] = await codesOf('month');
    const guess = (user, app = off, extra = {}) => call(app, 'plus/promo', user, { code: formatPromoCode(newPromoCode()) }, extra);
    const parallel = await Promise.all(Array.from({ length: PROMO_TRIES.account + 5 }, () => guess(learner)));
    assert.equal(parallel.filter((r) => r.statusCode === 400).length, PROMO_TRIES.account);
    assert.equal(parallel.filter((r) => r.statusCode === 429).length, 5);
    const blocked = await refused(429, 'too_many_attempts', manual, 'plus/promo', learner, { code: good });
    assert.ok(Number(blocked.headers['retry-after']) > 3000);
    await db.pool.query("UPDATE promo_attempts SET started_at = now() - interval '61 minutes' WHERE user_id = $1", [learner.user.id]);
    await ok(off, 'plus/promo', learner, { code: good });

    const fresh = await makeApp(db, options);
    try {
      const from = { remoteAddress: '203.0.113.7' };
      for (let i = 0; i < PROMO_TRIES.ip; i += PROMO_TRIES.account) {
        const user = await register(off);
        for (let n = 0; n < PROMO_TRIES.account; n++) assert.equal((await guess(user, fresh, from)).statusCode, 400);
      }
      const next = await register(off);
      assert.equal((await guess(next, fresh, from)).statusCode, 429);
      assert.equal((await guess(next, fresh, { remoteAddress: '203.0.113.8' })).statusCode, 400);
    } finally {
      await fresh.close();
    }

    const strict = await makeApp(db, { ...options, config: { rateLimit: { auth: 2 } } });
    try {
      const user = await register(off);
      await guess(user, strict);
      await guess(user, strict);
      await refused(429, 'rate_limited', strict, 'plus/promo', user, { code: 'x' });
    } finally {
      await strict.close();
    }
  });

  test('forever: codes are not spent on it, orders are refused', async () => {
    const learner = await register(off);
    await ok(off, 'plus/promo', learner, { code: (await codesOf('month'))[0] });
    assert.ok((await ok(manual, 'plus/orders', learner, { plan: 'year' })).pay);
    const state = await ok(manual, 'plus/promo', learner, { code: (await codesOf('forever'))[0] });
    assert.deepEqual([state.active, state.plan, state.until, state.forever], [true, 'forever', null, true]);
    assert.deepEqual(state.orders.map((o) => [o.state, o.pay]), [['pending', undefined]], 'nothing left to pay for');
    const [spare] = await codesOf('month');
    await refused(409, 'already_forever', off, 'plus/promo', learner, { code: spare });
    await refused(409, 'already_forever', off, 'plus/promo', learner, { code: 'нет такого' });
    await refused(409, 'already_forever', manual, 'plus/orders', learner, { plan: 'month' });
    await refused(409, 'already_forever', off, 'admin/plus/grant', owner, { account: String(learner.user.id), plan: 'month' });
    assert.equal((await ok(off, 'plus/promo', await register(off), { code: spare })).active, true);
  });

  test('manual ERIP: the order says where to pay, the owner confirms or cancels it', async () => {
    const learner = await register(off);
    const stranger = await register(off);
    await refused(400, 'invalid_request', manual, 'plus/orders', learner, { plan: 'week' });
    const [order, again] = await Promise.all([1, 2].map(() => ok(manual, 'plus/orders', learner, { plan: 'months6', amount: 1 })));
    assert.match(order.number, /^[1-9]\d{9}$/);
    assert.deepEqual([order.amount, order.currency, order.state, order.paidAt], [6900, 'BYN', 'pending', null]);
    assert.deepEqual(order.pay, { path: PATH, url: null, manual: true });
    assert.equal(again.number, order.number, 'a second click does not make a second order');
    assert.notEqual((await ok(manual, 'plus/orders', learner, { plan: 'month' })).number, order.number);
    assert.deepEqual((await ok(manual, 'plus', stranger)).orders, []);
    const mine = await ok(manual, 'plus', learner);
    assert.deepEqual([mine.active, mine.orders.length], [false, 2]);
    assert.ok(!('id' in mine.orders[0]) && !('user_id' in mine.orders[0]));
    assert.equal((await ok(off, 'plus', learner)).orders[0].pay, undefined, 'payments were switched off again');

    const queue = (await admin('orders')).orders;
    const row = queue.find((o) => o.number === order.number);
    assert.deepEqual([row.account, row.email, row.amount], [learner.user.id, learner.email, 6900]);
    const act = (action, status = 200) => call(off, 'admin/plus/orders', owner, { id: String(row.id), action }).then((res) => {
      assert.equal(res.statusCode, status, res.body);
    });
    const confirms = await Promise.all([1, 2, 3].map(() => call(off, 'admin/plus/orders', owner, { id: String(row.id), action: 'confirm' })));
    assert.deepEqual(confirms.map((r) => r.statusCode).sort(), [200, 409, 409]);
    const paid = await ok(manual, 'plus', learner);
    monthsFromNow(paid.until, 6);
    assert.equal(paid.orders.find((o) => o.number === order.number).state, 'paid');
    assert.equal((await admin('orders?state=paid')).orders[0].id, row.id);

    // A refund takes only this order's months away.
    await ok(off, 'plus/promo', learner, { code: (await codesOf('month'))[0] });
    await act('cancel');
    await act('cancel', 409);
    await act('confirm', 409);
    monthsFromNow((await ok(manual, 'plus', learner)).until, 1);
    await refused(404, 'not_found', off, 'admin/plus/orders', owner, { id: '999999', action: 'confirm' });
  });

  test('a changed price does not reuse the old order', async () => {
    const learner = await register(off);
    const old = await ok(manual, 'plus/orders', learner, { plan: 'month' });
    await db.pool.query('UPDATE plus_orders SET amount = 1000 WHERE number = $1', [old.number]);
    const next = await ok(manual, 'plus/orders', learner, { plan: 'month' });
    assert.notEqual(next.number, old.number);
    assert.equal(next.amount, 1500);
  });

  // ---------------------------------------------------------------- notifications

  const notify = (fields, { signature, body, ...headers } = {}) => {
    const payload = body ?? new URLSearchParams({ status: 'paid', currency: 'BYN', ...fields }).toString();
    return auto.inject({
      method: 'POST',
      url: '/api/payments/erip/notify',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-test-signature': signature ?? sign(payload), ...headers },
      payload,
    });
  };

  test('aggregator: invoice, then one activation however often the notification comes', async () => {
    const learner = await register(off);
    invoiceFails = true;
    await refused(502, 'payment_failed', auto, 'plus/orders', learner, { plan: 'months3' });
    assert.deepEqual((await ok(auto, 'plus', learner)).orders, [], 'the aggregator does not know this number yet');
    invoiceFails = false;
    const order = await ok(auto, 'plus/orders', learner, { plan: 'months3' });
    assert.deepEqual((await ok(auto, 'plus', learner)).orders, [order]);
    assert.deepEqual(order.pay, { path: PATH, url: `https://pay.example/${order.number}`, manual: false });
    assert.equal((await ok(auto, 'plus/orders', learner, { plan: 'months3' })).number, order.number);
    assert.deepEqual(invoices.filter((i) => i.number === order.number), [{ number: order.number, amount: 3900, currency: 'BYN', plan: 'months3' }]);

    const fields = { order: order.number, sum: '39.00', payment: 'p-1' };
    const answers = await Promise.all(Array.from({ length: 5 }, () => notify(fields)));
    assert.deepEqual(answers.map((r) => [r.statusCode, r.body]), Array(5).fill([200, '{"accepted":1}']));
    const state = await ok(auto, 'plus', learner);
    assert.equal(state.orders[0].state, 'paid');
    monthsFromNow(state.until, 3);

    // The same order paid a second time: no extra months, the owner sees the money.
    assert.equal((await notify({ ...fields, payment: 'p-2' })).statusCode, 200);
    assert.deepEqual((await ok(auto, 'plus', learner)).until, state.until);
    const { problems } = await admin('orders');
    assert.deepEqual(problems.filter((p) => p.number === order.number).map((p) => [p.payment, p.result, p.amount]), [['p-2', 'already_paid', 3900]]);
  });

  test('aggregator: an invoice without an id of its own is registered once and can be paid', async () => {
    const learner = await register(off);
    const usual = invoiceId;
    invoiceId = () => null;
    try {
      const order = await ok(auto, 'plus/orders', learner, { plan: 'month' });
      assert.equal((await ok(auto, 'plus/orders', learner, { plan: 'month' })).number, order.number);
      assert.equal(invoices.filter((i) => i.number === order.number).length, 1);
      assert.equal((await ok(auto, 'plus', learner)).orders[0].pay.url, `https://pay.example/${order.number}`);
    } finally {
      invoiceId = usual;
    }
  });

  test('aggregator: a bad signature, amount, currency or number activates nothing', async () => {
    const learner = await register(off);
    const order = await ok(auto, 'plus/orders', learner, { plan: 'year' });
    const fields = { order: order.number, sum: '119.00', payment: 'q-1' };
    const good = new URLSearchParams({ status: 'paid', currency: 'BYN', ...fields }).toString();
    assert.equal((await notify(fields, { signature: '' })).statusCode, 401);
    assert.equal((await notify(fields, { signature: 'zz' })).statusCode, 401);
    assert.equal((await notify(fields, { signature: createHmac('sha256', 'other').update(good).digest('hex') })).statusCode, 401);
    assert.equal((await notify(null, { signature: sign(good), body: `${good}&x=1` })).statusCode, 401, 'body changed after signing');
    assert.equal((await db.pool.query("SELECT 1 FROM plus_payments WHERE payment_id = 'q-1'")).rowCount, 0);

    const expect = async (changes, status) => assert.equal((await notify({ ...fields, ...changes })).statusCode, status, JSON.stringify(changes));
    await expect({ sum: '118.99' }, 409);
    await expect({ sum: '1190.00' }, 409);
    await expect({ currency: 'RUB' }, 409);
    await expect({ order: '1' }, 404);
    await expect({ sum: 'free' }, 400);
    await expect({ payment: '' }, 400);
    await expect({ status: 'expired' }, 200);
    assert.equal((await notify({ x: 'y'.repeat(17_000) })).statusCode, 413);
    assert.deepEqual((await ok(auto, 'plus', learner)).orders.map((o) => o.state), ['pending']);
    assert.equal((await ok(auto, 'plus', learner)).active, false);

    // The bytes are what is signed: another content type is fine, and a corrected repeat is applied.
    assert.equal((await notify(fields, { 'content-type': 'application/json' })).statusCode, 200);
    assert.equal((await ok(auto, 'plus', learner)).active, true);
  });

  test('aggregator: money for a cancelled order counts, a refunded one stays cancelled', async () => {
    const learner = await register(off);
    const order = await ok(auto, 'plus/orders', learner, { plan: 'month' });
    const { id } = (await admin('orders')).orders.find((o) => o.number === order.number);
    await admin('orders', { id: String(id), action: 'cancel' });
    const fields = { order: order.number, sum: '15', payment: 'r-1' };
    assert.equal((await notify(fields)).statusCode, 200);
    assert.equal((await ok(auto, 'plus', learner)).active, true);
    await admin('orders', { id: String(id), action: 'cancel' });
    for (const payment of ['r-1', 'r-2']) assert.equal((await notify({ ...fields, payment })).statusCode, 200);
    const state = await ok(auto, 'plus', learner);
    assert.deepEqual([state.active, state.orders[0].state], [false, 'cancelled']);
  });

  test('a deleted account: the order stays without a person, a late payment is shown to the owner', async () => {
    const learner = await register(off);
    const order = await ok(auto, 'plus/orders', learner, { plan: 'month' });
    await ok(auto, 'plus/promo', learner, { code: (await codesOf('month'))[0] });
    const gone = await auto.inject({ method: 'DELETE', url: '/api/me', headers: bearer(learner.token), payload: { password: learner.password } });
    assert.equal(gone.statusCode, 200, gone.body);
    assert.equal((await notify({ order: order.number, sum: '15.00', payment: 's-1' })).statusCode, 200);
    const { orders, problems } = await admin('orders');
    const row = orders.find((o) => o.number === order.number);
    assert.deepEqual([row.account, row.email], [null, null]);
    assert.equal(problems.find((p) => p.payment === 's-1').result, 'no_account');
    await refused(409, 'no_account', off, 'admin/plus/orders', owner, { id: String(row.id), action: 'confirm' });
  });

  // ---------------------------------------------------------------- the owner and one account

  test('grant and revoke by account id', async () => {
    const learner = await register(off, { name: 'Аня' });
    const account = String(learner.user.id);
    let view = await admin('grant', { account, plan: 'months3' });
    assert.deepEqual([view.id, view.name, view.active, view.plan, view.periods.length], [learner.user.id, 'Аня', true, 'months3', 1]);
    await ok(off, 'plus/promo', learner, { code: (await codesOf('month'))[0] });
    view = await admin(`account?id=${account}`);
    assert.deepEqual(view.periods.map((p) => p.source), ['promo', 'grant']);
    monthsFromNow(view.until, 4);
    view = await admin('revoke', { account });
    assert.deepEqual([view.active, view.until, view.periods.every((p) => p.revoked)], [false, null, true]);
    assert.equal((await ok(off, 'plus', learner)).active, false);
    view = await admin('grant', { account, plan: 'forever' });
    assert.equal(view.forever, true);
    for (const [path, payload] of [['account?id=99999999'], ['grant', { account: '99999999', plan: 'month' }], ['revoke', { account: '99999999' }]]) {
      await refused(404, 'not_found', off, `admin/plus/${path}`, owner, payload);
    }
    await refused(400, 'invalid_request', off, 'admin/plus/account?id=abc', owner);
  });

  test('merging accounts keeps the paid time and the orders', async () => {
    const [from, into] = [await register(off), await register(off)];
    const [shared] = await codesOf('month', { uses: 2 });
    await ok(off, 'plus/promo', from, { code: shared });
    await ok(off, 'plus/promo', into, { code: shared });
    await admin('grant', { account: String(from.user.id), plan: 'months6' });
    const order = await ok(manual, 'plus/orders', from, { plan: 'month' });
    await withTransaction(db.pool, (client) => mergeAccounts(client, from.user.id, into.user.id));
    const state = await ok(manual, 'plus', into);
    monthsFromNow(state.until, 7); // the shared code counts once
    assert.equal(state.orders[0].number, order.number);
    assert.equal((await call(manual, 'plus', from)).statusCode, 401);
  });

  test('a merge and a change of either account at the same moment wait for each other', async () => {
    for (const side of ['into', 'from']) {
      const pair = { from: await register(off), into: await register(off) };
      const [code] = await codesOf('month');
      await refused(400, 'promo_invalid', off, 'plus/promo', pair[side], { code: 'x' }); // its row of tries exists
      const during = [];
      await withTransaction(db.pool, async (client) => {
        // What identity.js holds before it calls mergeAccounts().
        await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [pair.into.user.id]);
        during.push(call(off, 'plus/promo', pair[side], { code }), call(manual, 'plus/orders', pair[side], { plan: 'month' }));
        for (const request of during) request.then(() => {}); // inject() starts only now
        await new Promise((done) => setTimeout(done, 200));
        await mergeAccounts(client, pair.from.user.id, pair.into.user.id);
      });
      assert.deepEqual((await Promise.all(during)).map((res) => res.statusCode), [200, 200], side);
      const state = await ok(manual, 'plus', pair.into);
      monthsFromNow(state.until, 1);
      assert.equal(state.orders.length, 1);
    }
  });
});
