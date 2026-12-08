// Email verification (/api/auth/verify/*) and the Telegram webhook (/api/telegram/webhook).
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { botReply, webhookSecret } from '../src/bot.js';
import { hashToken } from '../src/auth/tokens.js';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';

const db = await setupTestDb();
const tokenOf = (mail) => /#\/verify\?token=([A-Za-z0-9_-]{43})$/.exec(mail?.link ?? '')?.[1];

describe('email verification', { skip: db.skip }, () => {
  let app;
  const outbox = [];
  before(async () => {
    app = await makeApp(db, { onMail: (msg) => outbox.push(msg) });
  });
  after(async () => {
    await app?.close();
  });

  const lastVerifyMail = (to) => outbox.filter((m) => m.kind === 'email_verification' && m.to === to).at(-1);
  const me = async (token) => (await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(token) })).json().user;

  /** An account from before sign-up codes: email never confirmed. */
  async function legacyUser() {
    const u = await register(app);
    await db.pool.query('UPDATE users SET email_verified_at = NULL WHERE id = $1', [u.user.id]);
    return u;
  }

  test('a legacy unverified account gets a one-time link; confirming it verifies the account', async () => {
    const u = await legacyUser();
    assert.equal(u.user.emailVerified, true, 'new accounts are verified by the sign-up code');
    assert.equal((await me(u.token)).emailVerified, false);
    const sent = await app.inject({ method: 'POST', url: '/api/auth/verify/request', headers: bearer(u.token) });
    assert.equal(sent.statusCode, 200);
    await new Promise((r) => setImmediate(r));
    const token = tokenOf(lastVerifyMail(u.email));
    assert.ok(token, 'verification mail with a #/verify link');

    let res = await app.inject({ method: 'POST', url: '/api/auth/verify/confirm', payload: { token: 'A'.repeat(43) } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'verify_invalid');

    res = await app.inject({ method: 'POST', url: '/api/auth/verify/confirm', payload: { token } });
    assert.equal(res.statusCode, 200);
    assert.equal((await me(u.token)).emailVerified, true);

    res = await app.inject({ method: 'POST', url: '/api/auth/verify/confirm', payload: { token } });
    assert.equal(res.statusCode, 200, 'opening the link again after success is fine');

    res = await app.inject({ method: 'POST', url: '/api/auth/verify/request', headers: bearer(u.token) });
    assert.equal(res.statusCode, 200, 'already verified: nothing to send');
  });

  test('resend is throttled; an expired link is refused; a link for an old address is void', async () => {
    const u = await legacyUser();
    let res = await app.inject({ method: 'POST', url: '/api/auth/verify/request', headers: bearer(u.token) });
    assert.equal(res.statusCode, 200);
    res = await app.inject({ method: 'POST', url: '/api/auth/verify/request', headers: bearer(u.token) });
    assert.equal(res.statusCode, 429, 'a mail was sent a moment ago');
    assert.equal(res.json().error.code, 'too_soon');
    res = await app.inject({ method: 'POST', url: '/api/auth/verify/request' });
    assert.equal(res.statusCode, 401);

    await db.pool.query("UPDATE email_verifications SET created_at = now() - interval '2 minutes' WHERE user_id = $1", [u.user.id]);
    res = await app.inject({ method: 'POST', url: '/api/auth/verify/request', headers: bearer(u.token) });
    assert.equal(res.statusCode, 200);
    await new Promise((r) => setImmediate(r));
    const token = tokenOf(lastVerifyMail(u.email));
    await db.pool.query("UPDATE email_verifications SET expires_at = now() - interval '1 second' WHERE token_hash = $1", [hashToken(token)]);
    res = await app.inject({ method: 'POST', url: '/api/auth/verify/confirm', payload: { token } });
    assert.equal(res.statusCode, 400);

    await db.pool.query("UPDATE email_verifications SET expires_at = now() + interval '1 hour' WHERE token_hash = $1", [hashToken(token)]);
    await db.pool.query("UPDATE users SET email = 'changed-' || email WHERE id = $1", [u.user.id]);
    res = await app.inject({ method: 'POST', url: '/api/auth/verify/confirm', payload: { token } });
    assert.equal(res.statusCode, 400, 'the account no longer has the address the link was sent to');
    assert.equal((await me(u.token)).emailVerified, false);
  });

  test('a password reset also confirms the address', async () => {
    const u = await legacyUser();
    await app.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email } });
    await new Promise((r) => setImmediate(r));
    const mail = outbox.filter((m) => m.kind === 'password_reset' && m.to === u.email).at(-1);
    const token = /#\/reset\?token=([A-Za-z0-9_-]{43})$/.exec(mail.link)[1];
    const res = await app.inject({ method: 'POST', url: '/api/auth/reset/confirm', payload: { token, newPassword: 'brand-new-pass-1' } });
    assert.equal(res.statusCode, 200);
    const { rows: [row] } = await db.pool.query('SELECT email_verified_at FROM users WHERE id = $1', [u.user.id]);
    assert.ok(row.email_verified_at);
  });
});

describe('telegram webhook', { skip: db.skip }, () => {
  const TOKEN = '42:SECRET-BOT-TOKEN';
  let app;
  before(async () => {
    app = await makeApp(db, { env: { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_MODE: 'webhook', PUBLIC_URL: 'https://wordroom.example' } });
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const update = (text) => ({ update_id: 1, message: { message_id: 1, chat: { id: 555, type: 'private' }, text } });

  test('rejects requests without the secret; answers /start in the response body', async () => {
    let res = await app.inject({ method: 'POST', url: '/api/telegram/webhook', payload: update('/start') });
    assert.equal(res.statusCode, 401);
    res = await app.inject({
      method: 'POST', url: '/api/telegram/webhook', payload: update('/start'),
      headers: { 'x-telegram-bot-api-secret-token': 'wrong' },
    });
    assert.equal(res.statusCode, 401);

    const headers = { 'x-telegram-bot-api-secret-token': webhookSecret(TOKEN) };
    res = await app.inject({ method: 'POST', url: '/api/telegram/webhook', payload: update('/start'), headers });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.method, 'sendMessage');
    assert.equal(body.chat_id, 555);
    assert.deepEqual(body.reply_markup.inline_keyboard, [[{ text: 'Открыть Wordroom', web_app: { url: 'https://wordroom.example' } }]]);

    res = await app.inject({ method: 'POST', url: '/api/telegram/webhook', payload: update('hello'), headers });
    assert.deepEqual(res.json(), { ok: true });
    assert.ok(!webhookSecret(TOKEN).includes('SECRET'));
  });

  test('botReply handles commands with a bot suffix and ignores the rest', () => {
    assert.equal(botReply(update('/start@WordroomBot'), 'https://x').chat_id, 555);
    assert.equal(botReply(update('/help'), 'https://x').chat_id, 555);
    assert.equal(botReply({ update_id: 1 }, 'https://x'), null);
    assert.equal(botReply(update('/other'), 'https://x'), null);
  });
});
