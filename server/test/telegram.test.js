import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { InitDataError, signInitData, validateInitData } from '../src/telegram.js';
import { bearer, makeApp, setupTestDb } from './helpers.js';

const BOT_TOKEN = '123456789:AAFakeTokenForTestsOnly_xxxxxxxxxxxx';
const nowSec = () => Math.floor(Date.now() / 1000);
const tgUser = { id: 777000111, first_name: 'Иван', last_name: 'Петров', username: 'ivan_p', language_code: 'ru' };

/** Builds initData the way Telegram does, computed independently of src/telegram.js. */
function telegramInitData(fields, token = BOT_TOKEN) {
  const entries = Object.entries(fields).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]);
  const dataCheckString = entries
    .slice()
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(dataCheckString).digest('hex');
  return new URLSearchParams([...entries, ['hash', hash]]).toString();
}

const fields = (over = {}) => ({
  query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
  user: tgUser,
  auth_date: nowSec() - 60,
  signature: 'c2lnbmF0dXJl',
  ...over,
});

const reason = (fn) => {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof InitDataError, `expected InitDataError, got ${err}`);
    return err.reason;
  }
  return 'valid';
};

describe('telegram initData validation', () => {
  test('accepts data signed per the Telegram algorithm and parses the user', () => {
    const data = validateInitData(telegramInitData(fields()), BOT_TOKEN);
    assert.deepEqual(data.user, tgUser);
    assert.equal(data.queryId, 'AAHdF6IQAAAAAN0XohDhrOrc');
    assert.ok(data.authDate > 0);
  });

  test('signInitData matches the independent implementation', () => {
    const f = fields({ auth_date: 1_700_000_000 });
    const ours = new URLSearchParams(signInitData({ ...f, user: JSON.stringify(f.user) }, BOT_TOKEN)).get('hash');
    const theirs = new URLSearchParams(telegramInitData(f)).get('hash');
    assert.equal(ours, theirs);
  });

  test('rejects tampered, foreign, malformed and expired data', () => {
    const good = telegramInitData(fields());
    const tampered = good.replace('ivan_p', 'eve');
    assert.equal(reason(() => validateInitData(tampered, BOT_TOKEN)), 'bad_hash');
    assert.equal(reason(() => validateInitData(telegramInitData(fields(), '987:OtherBot'), BOT_TOKEN)), 'bad_hash');
    const noHash = new URLSearchParams(good);
    noHash.delete('hash');
    assert.equal(reason(() => validateInitData(noHash.toString(), BOT_TOKEN)), 'malformed');
    assert.equal(reason(() => validateInitData(`${good}&user=x`, BOT_TOKEN)), 'malformed', 'duplicate keys');
    assert.equal(reason(() => validateInitData('', BOT_TOKEN)), 'malformed');
    // 24 hours is the limit.
    assert.equal(reason(() => validateInitData(telegramInitData(fields({ auth_date: nowSec() - 86_400 + 30 })), BOT_TOKEN)), 'valid');
    assert.equal(reason(() => validateInitData(telegramInitData(fields({ auth_date: nowSec() - 86_401 - 5 })), BOT_TOKEN)), 'expired');
    assert.equal(reason(() => validateInitData(telegramInitData(fields({ auth_date: nowSec() + 3600 })), BOT_TOKEN)), 'malformed');
    assert.equal(reason(() => validateInitData(telegramInitData(fields({ user: { first_name: 'x' } })), BOT_TOKEN)), 'no_user');
    assert.equal(reason(() => validateInitData(telegramInitData(fields({ user: 'not json' })), BOT_TOKEN)), 'no_user');
  });
});

const db = await setupTestDb();

describe('POST /api/auth/telegram', { skip: db.skip }, () => {
  let app;
  before(async () => {
    app = await makeApp(db, { env: { TELEGRAM_BOT_TOKEN: BOT_TOKEN } });
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const signIn = (initData, target = app) =>
    target.inject({ method: 'POST', url: '/api/auth/telegram', payload: { initData } });

  test('valid initData creates the user once and returns a session', async () => {
    const res = await signIn(telegramInitData(fields()));
    assert.equal(res.statusCode, 200, res.body);
    const { user, token } = res.json();
    assert.deepEqual(user.telegram, { id: tgUser.id, username: 'ivan_p' });
    assert.equal(user.name, 'Иван Петров');
    assert.equal(user.email, null);
    assert.equal(user.hasPassword, false);
    assert.ok(res.cookies.find((c) => c.name === 'wr_session'));
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(token) });
    assert.equal(me.json().user.id, user.id);

    // The learner renames themselves; signing in again keeps the name and the account.
    await app.inject({ method: 'PATCH', url: '/api/me', headers: bearer(token), payload: { name: 'Ваня' } });
    const again = await signIn(telegramInitData(fields({ user: { ...tgUser, username: 'ivan_new' } })));
    assert.equal(again.statusCode, 200);
    assert.equal(again.json().user.id, user.id);
    assert.equal(again.json().user.name, 'Ваня');
    assert.equal(again.json().user.telegram.username, 'ivan_new');

    // A Telegram-only account has no password, so it can be deleted without one.
    const del = await app.inject({ method: 'DELETE', url: '/api/me', headers: bearer(token) });
    assert.equal(del.statusCode, 200);
  });

  test('invalid and expired initData are rejected with 401', async () => {
    let res = await signIn(telegramInitData(fields()).replace('ivan_p', 'mallory'));
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error.code, 'telegram_invalid');
    res = await signIn(telegramInitData(fields({ auth_date: nowSec() - 2 * 86_400 })));
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error.code, 'telegram_expired');
    res = await app.inject({ method: 'POST', url: '/api/auth/telegram', payload: {} });
    assert.equal(res.statusCode, 400);
  });

  test('without TELEGRAM_BOT_TOKEN the endpoint answers 503', async () => {
    const plain = await makeApp(db);
    try {
      const res = await signIn(telegramInitData(fields()), plain);
      assert.equal(res.statusCode, 503);
      assert.equal(res.json().error.code, 'telegram_disabled');
    } finally {
      await plain.close();
    }
  });
});
