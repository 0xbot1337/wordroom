// Partner tutors: application, invitation, rewards from paid orders, payouts, account merges.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { mergeAccounts } from '../src/auth/merge.js';
import { withTransaction } from '../src/db.js';
import { DEFAULT_PERCENT, JOIN_DAYS, share } from '../src/partners.js';
import { bearer, makeApp, register, setupTestDb, uniqueEmail } from './helpers.js';

const db = await setupTestDb();

test('a share is whole kopecks, rounded down', () => {
  assert.deepEqual([share(1500, 10), share(3999, 10), share(1, 10), share(11900, 15)], [150, 399, 0, 1785]);
});

describe('partners', { skip: db.skip }, () => {
  const mails = [];
  const ownerEmail = uniqueEmail('owner');
  let app;
  let owner;
  let tutor;
  let code;
  let partnerId;

  const call = (path, user, payload) => app.inject({ method: payload ? 'POST' : 'GET', url: `/api/${path}`, headers: user ? bearer(user.token) : {}, payload });
  const ok = async (...args) => { const res = await call(...args); assert.equal(res.statusCode, 200, res.body); return res.json(); };
  const refused = async (status, error, ...args) => {
    const res = await call(...args);
    assert.equal(res.statusCode, status, res.body);
    assert.equal(res.json().error.code, error);
  };
  const buy = async (user, plan) => {
    const order = await ok('plus/orders', user, { plan });
    const { rows: [row] } = await db.pool.query('SELECT id FROM plus_orders WHERE number = $1', [order.number]);
    await ok('admin/plus/orders', owner, { id: row.id, action: 'confirm' });
    return row.id;
  };

  before(async () => {
    app = await makeApp(db, {
      testOwnerDigest: createHash('sha256').update(ownerEmail).digest('hex'),
      onMail: (mail) => mails.push(mail),
      env: { ERIP_SERVICE_PATH: 'Расчёт > Wordroom' },
    });
    owner = await register(app, { email: ownerEmail });
    tutor = await register(app);
    await refused(403, 'admin_required', 'admin/partners', owner);
    await ok('admin/code', owner, {});
    await ok('admin/verify', owner, { code: mails.findLast((m) => m.to === ownerEmail && m.code).code });
  });
  after(async () => { await app?.close(); await db.teardown(); });

  test('an application waits for the owner', async () => {
    assert.equal((await call('partner', null)).statusCode, 401);
    assert.deepEqual(await ok('partner', tutor), { percent: DEFAULT_PERCENT, currency: 'BYN', invitedBy: null, partner: null });
    await refused(400, 'invalid_request', 'partner', tutor, { name: ' ', about: 'Готовлю к ЦТ и ЦЭ' });
    await ok('partner', tutor, { name: 'Анна', about: 'Готовлю к ЦТ и ЦЭ' });
    const { partner } = await ok('partner', tutor, { name: 'Анна  Ивановна', about: 'Готовлю к ЦТ и ЦЭ' });
    assert.deepEqual([partner.state, partner.name, partner.code], ['pending', 'Анна Ивановна', undefined]);
    const [row] = (await ok('admin/partners', owner)).partners;
    partnerId = row.id;
    const learner = await register(app);
    await refused(404, 'not_found', 'partner/join', learner, { code: row.code });
    await refused(403, 'admin_required', 'admin/partners', tutor, { id: partnerId, state: 'active' });
    await ok('admin/partners', owner, { id: partnerId, state: 'active' });
    code = (await ok('partner', tutor)).partner.code;
    assert.equal(code, row.code);
    await refused(409, 'conflict', 'partner', tutor, { name: 'Другое имя', about: 'Готовлю к ЦТ и ЦЭ' });
  });

  test('an invitation works once, for a new account, not for the tutor', async () => {
    assert.deepEqual(await ok(`partner/invite/${code.toUpperCase()}`, null), { name: 'Анна Ивановна' });
    await refused(404, 'not_found', 'partner/invite/zzzzzzzz', null);
    await refused(409, 'own_invite', 'partner/join', tutor, { code });
    const learner = await register(app);
    assert.deepEqual(await ok('partner/join', learner, { code }), { name: 'Анна Ивановна' });
    await ok('partner/join', learner, { code });
    assert.equal((await ok('partner', learner)).invitedBy, 'Анна Ивановна');
    const old = await register(app);
    await db.pool.query('UPDATE users SET created_at = now() - make_interval(days => $2) WHERE id = $1', [old.user.id, JOIN_DAYS + 1]);
    await refused(409, 'not_new', 'partner/join', old, { code });
    assert.equal((await ok('partner', tutor)).partner.invited, 1);
  });

  test('paid orders of invited students bring the share, a refund takes it back', async () => {
    const learner = await register(app);
    await ok('partner/join', learner, { code });
    const stranger = await register(app);
    await buy(stranger, 'year');
    assert.equal((await ok('partner', tutor)).partner.earned, 0);
    await buy(learner, 'month');
    await ok('admin/partners', owner, { id: partnerId, percent: 20 });
    const second = await buy(learner, 'months3');
    let { partner } = await ok('partner', tutor);
    assert.deepEqual([partner.buyers, partner.earned, partner.balance], [1, 150 + 780, 930]);
    assert.deepEqual(partner.rewards.map((r) => [r.plan, r.percent, r.amount]), [['months3', 20, 780], ['month', 10, 150]]);
    assert.ok(!JSON.stringify(partner).includes(learner.user.email), 'no student data');

    await refused(400, 'invalid_request', 'admin/partners/payout', owner, { id: partnerId, amount: 931 });
    await ok('admin/partners/payout', owner, { id: partnerId, amount: 900, note: 'на карту' });
    await ok('admin/plus/orders', owner, { id: second, action: 'cancel' });
    ({ partner } = await ok('partner', tutor));
    assert.deepEqual([partner.earned, partner.paid, partner.balance, partner.rewards[0].cancelled], [150, 900, -750, true]);
  });

  test('a blocked partner keeps the history but earns nothing new', async () => {
    const learner = await register(app);
    await ok('partner/join', learner, { code });
    await ok('admin/partners', owner, { id: partnerId, state: 'blocked' });
    await buy(learner, 'month');
    await refused(404, 'not_found', `partner/invite/${code}`, null);
    assert.deepEqual((({ state, earned }) => [state, earned])((await ok('partner', tutor)).partner), ['blocked', 150]);
    await ok('admin/partners', owner, { id: partnerId, state: 'active' });
  });

  test('merging accounts keeps the partner, the invitation and the money', async () => {
    const main = await register(app);
    await withTransaction(db.pool, (client) => mergeAccounts(client, tutor.user.id, main.user.id));
    const { partner } = await ok('partner', main);
    assert.deepEqual([partner.code, partner.earned], [code, 150]);
    const learner = await register(app);
    await ok('partner/join', learner, { code });
    const before = partner.invited;
    await withTransaction(db.pool, (client) => mergeAccounts(client, learner.user.id, main.user.id));
    assert.equal((await ok('partner', main)).partner.invited, before, 'nobody is their own student');
  });

  test('a deleted account leaves the money history', async () => {
    await db.pool.query('DELETE FROM users WHERE id = (SELECT user_id FROM partners WHERE id = $1)', [partnerId]);
    const row = (await ok('admin/partners', owner)).partners.find((p) => p.id === partnerId);
    assert.deepEqual([row.account, row.earned, row.paid], [null, 150, 900]);
  });
});
