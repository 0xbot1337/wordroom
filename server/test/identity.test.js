// Sign-up codes, Telegram codes through the bot, linking and merging accounts, Google sign-in.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { webhookSecret } from '../src/bot.js';
import { bearer, makeApp, register, setupTestDb, uniqueEmail } from './helpers.js';

const db = await setupTestDb();
const BOT_TOKEN = '42:SECRET-BOT-TOKEN';
const tick = () => new Promise((r) => setImmediate(r));

/** Fake Google token endpoint: the next exchange returns these claims. */
const google = { claims: null, requests: [] };
async function fetchImpl(url, init) {
  if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
    google.requests.push(Object.fromEntries(new URLSearchParams(String(init.body))));
    const payload = Buffer.from(JSON.stringify(google.claims)).toString('base64url');
    return new Response(JSON.stringify({ id_token: `x.${payload}.sig` }), { headers: { 'content-type': 'application/json' } });
  }
  throw new Error(`unexpected fetch ${url}`);
}

describe('identity', { skip: db.skip }, () => {
  let app;
  const outbox = [];
  before(async () => {
    app = await makeApp(db, {
      onMail: (msg) => outbox.push(msg),
      fetchImpl,
      env: {
        TELEGRAM_BOT_TOKEN: BOT_TOKEN,
        TELEGRAM_BOT_USERNAME: 'wordroom_test_bot',
        TELEGRAM_BOT_MODE: 'webhook',
        PUBLIC_URL: 'http://localhost',
        GOOGLE_CLIENT_ID: 'client-1.apps.googleusercontent.com',
        GOOGLE_CLIENT_SECRET: 'google-secret',
      },
    });
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const post = (url, payload, token) =>
    app.inject({ method: 'POST', url, payload, headers: token ? bearer(token) : {} });
  const codeMail = (to) => outbox.filter((m) => m.to === to && m.code).at(-1);
  const me = async (token) => (await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(token) })).json().user;

  /** What the bot answers to /start <payload> from Telegram user `tg`. */
  async function bot(payload, tg = { id: 777, username: 'learner', first_name: 'Маша' }) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret(BOT_TOKEN) },
      payload: { update_id: 1, message: { message_id: 1, from: tg, chat: { id: tg.id, type: 'private' }, text: `/start ${payload}` } },
    });
    assert.equal(res.statusCode, 200);
    return res.json();
  }
  const codeFrom = (answer) => /<code>(\d{6})<\/code>/.exec(answer.text)?.[1];

  test('sign-up needs the mailed code; wrong codes are counted; the account is verified', async () => {
    const email = uniqueEmail('code');
    let res = await post('/api/auth/register', { email, code: '000000', password: 'long enough 1' });
    assert.equal(res.statusCode, 400, 'no code was requested');
    assert.equal(res.json().error.code, 'code_invalid');

    res = await post('/api/auth/register/start', { email });
    assert.equal(res.statusCode, 200);
    await tick();
    const { code } = codeMail(email);
    assert.match(code, /^\d{6}$/);
    assert.equal((await post('/api/auth/register/start', { email })).statusCode, 429, 'one code per minute');

    const wrong = code === '111111' ? '222222' : '111111';
    res = await post('/api/auth/register', { email, code: wrong, password: 'long enough 1' });
    assert.equal(res.json().error.code, 'code_wrong');
    assert.match(res.json().error.message, /Осталось попыток: 4/);

    res = await post('/api/auth/register', { email, code, password: 'long enough 1', name: 'Ира' });
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().user.emailVerified, true);
    res = await post('/api/auth/register', { email, code, password: 'long enough 1' });
    assert.equal(res.statusCode, 400, 'a code works once');
  });

  test('five wrong codes burn the code', async () => {
    const email = uniqueEmail('burn');
    await post('/api/auth/register/start', { email });
    await tick();
    const { code } = codeMail(email);
    const wrong = code === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) await post('/api/auth/register', { email, code: wrong, password: 'long enough 1' });
    const res = await post('/api/auth/register', { email, code, password: 'long enough 1' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'code_invalid');
  });

  test('Telegram sign-in on the site: link to the bot, code from the bot, account created once', async () => {
    let res = await post('/api/auth/telegram/code/start', {});
    assert.equal(res.statusCode, 200);
    const { id, url } = res.json();
    assert.equal(url, `https://t.me/wordroom_test_bot?start=login_${id}`);

    res = await post('/api/auth/telegram/code/confirm', { id, code: '123456' });
    assert.equal(res.json().error.code, 'code_pending', 'the bot has not been opened yet');

    const answer = await bot(`login_${id}`);
    assert.equal(answer.method, 'sendMessage');
    const code = codeFrom(answer);
    assert.ok(code);
    res = await post('/api/auth/telegram/code/confirm', { id, code });
    assert.equal(res.statusCode, 200);
    const first = res.json().user;
    assert.deepEqual(first.telegram, { id: 777, username: 'learner' });
    assert.equal(first.name, 'Маша');

    // Another Telegram user cannot take over a request that is already bound.
    const { id: id2 } = (await post('/api/auth/telegram/code/start', {})).json();
    await bot(`login_${id2}`);
    const stolen = await bot(`login_${id2}`, { id: 999, first_name: 'X' });
    assert.match(stolen.text, /устарела/);

    // Signing in again finds the same account.
    const code2 = codeFrom(await bot(`login_${id2}`));
    res = await post('/api/auth/telegram/code/confirm', { id: id2, code: code2 });
    assert.equal(res.json().user.id, first.id);

    assert.match((await bot('login_bad')).text, /Wordroom/, 'anything else gets the welcome');
  });

  test('linking Telegram to an email account merges the Telegram-only account and its progress', async () => {
    // Telegram-only account (as created by the Mini App) with some progress.
    const tg = { id: 4242, username: 'tg_user', first_name: 'Петя' };
    const { id: lid } = (await post('/api/auth/telegram/code/start', {})).json();
    const lcode = codeFrom(await bot(`login_${lid}`, tg));
    const tgToken = (await post('/api/auth/telegram/code/confirm', { id: lid, code: lcode })).json().token;
    await post('/api/sync', { since: 0, items: [
      { key: 'p:words:a', value: { v: 'tg' }, updatedAt: 2000 },
      { key: 'p:words:b', value: { v: 'tg-old' }, updatedAt: 1000 },
    ], reviews: [{ k: 'words:a', r: 3, t: 1500 }] }, tgToken);

    const u = await register(app);
    await post('/api/sync', { since: 0, items: [{ key: 'p:words:b', value: { v: 'web' }, updatedAt: 1500 }] }, u.token);

    let res = await post('/api/auth/telegram/link/start', {}, u.token);
    const { id, url } = res.json();
    assert.ok(url.endsWith(`?start=link_${id}`));
    const code = codeFrom(await bot(`link_${id}`, tg));
    res = await post('/api/auth/telegram/link/confirm', { id, code }, u.token);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json().user.telegram, { id: 4242, username: 'tg_user' });

    const { rows } = await db.pool.query("SELECT key, value->>'v' AS v FROM kv WHERE user_id = $1 ORDER BY key", [u.user.id]);
    assert.deepEqual(rows, [{ key: 'p:words:a', v: 'tg' }, { key: 'p:words:b', v: 'web' }], 'last writer wins per key');
    const { rows: reviews } = await db.pool.query('SELECT k FROM reviews WHERE user_id = $1', [u.user.id]);
    assert.equal(reviews.length, 1);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(tgToken) })).statusCode, 401, 'old account is gone');

    // The Mini App now signs straight into the merged account.
    const { id: again } = (await post('/api/auth/telegram/code/start', {})).json();
    const c = codeFrom(await bot(`login_${again}`, tg));
    assert.equal((await post('/api/auth/telegram/code/confirm', { id: again, code: c })).json().user.id, u.user.id);

    // A Telegram that belongs to an account with its own email is not merged.
    const v = await register(app);
    const { id: id3 } = (await post('/api/auth/telegram/link/start', {}, v.token)).json();
    const code3 = codeFrom(await bot(`link_${id3}`, tg));
    res = await post('/api/auth/telegram/link/confirm', { id: id3, code: code3 }, v.token);
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, 'telegram_taken');
  });

  test('adding an email to a Telegram account: new address, or merge into its account', async () => {
    const tgLogin = async (tg) => {
      const { id } = (await post('/api/auth/telegram/code/start', {})).json();
      const code = codeFrom(await bot(`login_${id}`, tg));
      return (await post('/api/auth/telegram/code/confirm', { id, code })).json().token;
    };
    // New address.
    const t1 = await tgLogin({ id: 5001, first_name: 'A' });
    const fresh = uniqueEmail('link');
    assert.equal((await post('/api/auth/email/link/start', { email: fresh }, t1)).statusCode, 200);
    await tick();
    let res = await post('/api/auth/email/link/confirm', { email: fresh, code: codeMail(fresh).code, password: 'long enough 1' }, t1);
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().user.email, fresh);
    assert.equal(res.json().user.emailVerified, true);
    assert.equal(res.json().user.hasPassword, true);

    // Address of an existing account: the Telegram account joins it and gets a session there.
    const owner = await register(app);
    const t2 = await tgLogin({ id: 5002, first_name: 'B' });
    // Its sign-up code was mailed a moment ago: one code per address per minute.
    assert.equal((await post('/api/auth/email/link/start', { email: owner.email }, t2)).statusCode, 429);
    await db.pool.query("UPDATE email_codes SET created_at = now() - interval '2 minutes' WHERE email = $1", [owner.email]);
    assert.equal((await post('/api/auth/email/link/start', { email: owner.email }, t2)).statusCode, 200);
    await tick();
    res = await post('/api/auth/email/link/confirm', { email: owner.email, code: codeMail(owner.email).code }, t2);
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.id, owner.user.id);
    assert.equal(res.json().user.telegram.id, 5002);
    assert.ok(res.json().token);
    assert.equal((await me(res.json().token)).id, owner.user.id);
  });

  test('Google: start redirects with PKCE; callback signs in, links by verified email, takes over unproven accounts', async () => {
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/auth/providers' })).json(), { google: true, telegram: true });

    const start = async (query = '', headers = {}) => {
      const res = await app.inject({ method: 'GET', url: `/api/auth/google/start${query}`, headers });
      assert.equal(res.statusCode, 302);
      const loc = new URL(res.headers.location);
      const cookie = res.cookies.find((c) => c.name === 'wr_google');
      return { loc, cookie: `wr_google=${encodeURIComponent(cookie.value)}` };
    };
    const callback = async ({ loc, cookie }, extra = '') => {
      const state = loc.searchParams.get('state');
      const res = await app.inject({ method: 'GET', url: `/api/auth/google/callback?code=abc&state=${state}`, headers: { cookie: cookie + extra } });
      assert.equal(res.statusCode, 302);
      return { res, to: res.headers.location, session: res.cookies.find((c) => c.name === 'wr_session')?.value };
    };

    let s = await start();
    assert.equal(s.loc.origin + s.loc.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(s.loc.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(s.loc.searchParams.get('redirect_uri'), 'http://localhost/api/auth/google/callback');

    // Bad state is refused.
    let res = await app.inject({ method: 'GET', url: '/api/auth/google/callback?code=abc&state=nope', headers: { cookie: s.cookie } });
    assert.match(res.headers.location, /error=google_state/);

    // New Google user.
    const exp = Math.floor(Date.now() / 1000) + 600;
    const newEmail = uniqueEmail('g');
    google.claims = { iss: 'https://accounts.google.com', aud: 'client-1.apps.googleusercontent.com', exp, sub: 'g-1', email: newEmail, email_verified: true, given_name: 'Гоша' };
    s = await start();
    let cb = await callback(s);
    assert.match(cb.to, /#\/account\?google=signed-in$/);
    assert.ok(cb.session);
    assert.equal(google.requests.at(-1).code_verifier.length, 86);
    let user = await me(cb.session);
    assert.equal(user.email, newEmail);
    assert.equal(user.emailVerified, true);
    assert.equal(user.google, true);
    assert.equal(user.name, 'Гоша');

    // Wrong audience is refused.
    google.claims = { ...google.claims, aud: 'someone-else' };
    cb = await callback(await start());
    assert.match(cb.to, /error=google_failed/);

    // Existing verified email account: linked, password kept.
    const existing = await register(app);
    google.claims = { iss: 'accounts.google.com', aud: 'client-1.apps.googleusercontent.com', exp, sub: 'g-2', email: existing.email, email_verified: true };
    cb = await callback(await start());
    user = await me(cb.session);
    assert.equal(user.id, existing.user.id);
    assert.equal(user.hasPassword, true);

    // Unproven (legacy) account with that address: the Google owner takes it over.
    const squat = await register(app);
    await db.pool.query('UPDATE users SET email_verified_at = NULL WHERE id = $1', [squat.user.id]);
    google.claims = { ...google.claims, sub: 'g-3', email: squat.email };
    cb = await callback(await start());
    user = await me(cb.session);
    assert.equal(user.id, squat.user.id);
    assert.equal(user.hasPassword, false);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(squat.token) })).statusCode, 401);

    // Linking from a signed-in account.
    const plain = await register(app);
    google.claims = { ...google.claims, sub: 'g-4', email: uniqueEmail('other') };
    s = await start('?mode=link', { cookie: `wr_session=${plain.token}` });
    cb = await callback(s, `; wr_session=${plain.token}`);
    assert.match(cb.to, /google=linked/);
    assert.equal((await me(plain.token)).google, true);
    // The same Google account cannot be linked to a second account.
    const second = await register(app);
    s = await start('?mode=link', { cookie: `wr_session=${second.token}` });
    cb = await callback(s, `; wr_session=${second.token}`);
    assert.match(cb.to, /error=google_taken/);
  });
});
