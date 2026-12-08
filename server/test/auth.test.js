import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { cleanupExpired } from '../src/auth/session.js';
import { hashToken } from '../src/auth/tokens.js';
import { bearer, login, makeApp, register, setupTestDb, startRegistration, TEST_CODE, uniqueEmail } from './helpers.js';

const db = await setupTestDb();

describe('auth', { skip: db.skip }, () => {
  let app;
  const outbox = [];

  before(async () => {
    app = await makeApp(db, { onMail: (msg) => outbox.push(msg) });
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  test('health reports the database', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual({ ...res.json(), version: 'x' }, { ok: true, db: true, version: 'x' });
  });

  test('register normalizes the email, sets an httpOnly cookie and returns {user, token}', async () => {
    assert.equal((await startRegistration(app, '  Alice.Smith@Example.COM ')).statusCode, 200);
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: '  Alice.Smith@Example.COM ', code: TEST_CODE, password: 'secret-pass-1', name: '  Алиса  ' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.user.email, 'alice.smith@example.com');
    assert.equal(body.user.name, 'Алиса');
    assert.equal(body.user.hasPassword, true);
    assert.equal(body.user.telegram, null);
    assert.match(body.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(body.user.password_hash, undefined);
    const cookie = res.cookies.find((c) => c.name === 'wr_session');
    assert.equal(cookie.value, body.token);
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, 'Lax');
    assert.equal(cookie.path, '/api');
    assert.equal(cookie.maxAge, 60 * 86400);
    assert.notEqual(cookie.secure, true, 'COOKIE_SECURE defaults to off outside production');

    // The token is stored only as a sha256 hash.
    const { rows } = await db.pool.query('SELECT token_hash FROM sessions WHERE token_hash = $1', [hashToken(body.token)]);
    assert.equal(rows.length, 1);
    const raw = await db.pool.query("SELECT count(*)::int AS n FROM sessions WHERE encode(token_hash, 'escape') = $1", [body.token]);
    assert.equal(raw.rows[0].n, 0);
    const { rows: [u] } = await db.pool.query('SELECT password_hash FROM users WHERE id = $1', [body.user.id]);
    assert.match(u.password_hash, /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    assert.ok(!u.password_hash.includes('secret-pass-1'));
  });

  test('register rejects a duplicate email in any letter case', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register/start',
      payload: { email: 'ALICE.SMITH@example.com' },
    });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, 'email_taken');
  });

  test('register enforces the password policy and email format', async () => {
    const email = uniqueEmail();
    await startRegistration(app, email);
    let res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, code: TEST_CODE, password: 'short' } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'weak_password');
    assert.match(res.json().error.message, /не короче 8/);
    res = await app.inject({ method: 'POST', url: '/api/auth/register/start', payload: { email: 'not-an-email' } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'invalid_request');
    res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: uniqueEmail() } });
    assert.equal(res.statusCode, 400);
    res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { 'content-type': 'text/plain' },
      payload: '{"email":"x@example.com","password":"long-enough-1"}',
    });
    assert.equal(res.statusCode, 415, 'text/plain bodies are not accepted');
  });

  test('login works with any email case; wrong password and unknown email get the same generic error', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'Alice.Smith@EXAMPLE.com', password: 'secret-pass-1' },
    });
    assert.equal(res.statusCode, 200);
    assert.match(res.json().token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(res.json().user.email, 'alice.smith@example.com');

    const wrong = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'alice.smith@example.com', password: 'wrong-pass-1' } });
    const unknown = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'nobody@example.com', password: 'wrong-pass-1' } });
    assert.equal(wrong.statusCode, 401);
    assert.equal(unknown.statusCode, 401);
    assert.deepEqual(wrong.json(), unknown.json());
    assert.deepEqual(wrong.json(), { error: { code: 'invalid_credentials', message: 'Неверная почта или пароль.' } });
    assert.equal(wrong.cookies.length, 0);
  });

  test('me works with the cookie and with a Bearer token; 401 otherwise', async () => {
    const u = await register(app);
    let res = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { wr_session: u.token } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.id, u.user.id);
    res = await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.email, u.email);
    res = await app.inject({ method: 'GET', url: '/api/auth/me' });
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.json(), { error: { code: 'unauthorized', message: 'Нужно войти в аккаунт.' } });
    res = await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer('x'.repeat(43)) });
    assert.equal(res.statusCode, 401);
    res = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: 'Basic abc' } });
    assert.equal(res.statusCode, 401);
  });

  test('logout deletes the session and clears the cookie', async () => {
    const u = await register(app);
    const other = await login(app, u.email, u.password);
    // A browser sends Origin with every POST; cookie-authenticated writes without it are refused (CSRF).
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { wr_session: u.token },
      headers: { origin: 'http://localhost:5173' },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true });
    const cleared = res.cookies.find((c) => c.name === 'wr_session');
    assert.equal(cleared.value, '');
    let me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) });
    assert.equal(me.statusCode, 401);
    me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(other) });
    assert.equal(me.statusCode, 200, 'other devices stay signed in');
    // Logging out twice is harmless.
    const again = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: bearer(u.token) });
    assert.equal(again.statusCode, 200);
  });

  test('expired sessions are rejected; sessions past half-life are extended', async () => {
    const u = await register(app);
    await db.pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE token_hash = $1", [hashToken(u.token)]);
    let res = await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) });
    assert.equal(res.statusCode, 401);

    const fresh = await login(app, u.email, u.password);
    await db.pool.query("UPDATE sessions SET expires_at = now() + interval '10 days' WHERE token_hash = $1", [hashToken(fresh)]);
    res = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { wr_session: fresh } });
    assert.equal(res.statusCode, 200);
    assert.ok(res.cookies.find((c) => c.name === 'wr_session'), 'cookie is re-issued on renewal');
    const { rows: [s] } = await db.pool.query(
      "SELECT expires_at > now() + interval '59 days' AS extended FROM sessions WHERE token_hash = $1",
      [hashToken(fresh)],
    );
    assert.equal(s.extended, true);
  });

  test('cleanupExpired removes expired sessions and old reset tokens', async () => {
    const u = await register(app);
    const keep = await login(app, u.email, u.password);
    await db.pool.query("UPDATE sessions SET expires_at = now() - interval '1 hour' WHERE token_hash = $1", [hashToken(u.token)]);
    const removed = await cleanupExpired(db.pool);
    assert.ok(removed.sessions >= 1);
    const { rows } = await db.pool.query('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [u.user.id]);
    assert.equal(rows[0].n, 1);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(keep) })).statusCode, 200);
  });

  test('password change: checks the current password, revokes other sessions', async () => {
    const u = await register(app, { password: 'old-password-1' });
    const second = await login(app, u.email, 'old-password-1');
    let res = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: bearer(u.token),
      payload: { currentPassword: 'wrong-password', newPassword: 'new-password-1' },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error.code, 'wrong_password');
    res = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: bearer(u.token),
      payload: { currentPassword: 'old-password-1', newPassword: 'short' },
    });
    assert.equal(res.statusCode, 400);
    res = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { currentPassword: 'old-password-1', newPassword: 'new-password-1' },
    });
    assert.equal(res.statusCode, 401);
    res = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: bearer(u.token),
      payload: { currentPassword: 'old-password-1', newPassword: 'new-password-1' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(second) })).statusCode, 401);
    const oldLogin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: u.email, password: 'old-password-1' } });
    assert.equal(oldLogin.statusCode, 401);
    await login(app, u.email, 'new-password-1');
  });

  test('password reset: always ok, mails a one-time link, revokes sessions', async () => {
    const u = await register(app, { password: 'forgotten-pass-1' });
    outbox.length = 0;
    let res = await app.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: 'nobody-here@example.com' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true });
    assert.equal(outbox.length, 0);

    res = await app.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email.toUpperCase() } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true });
    assert.equal(outbox.length, 1);
    const mail = outbox[0];
    assert.equal(mail.to, u.email);
    assert.match(mail.subject, /Сброс пароля/);
    const token = /#\/reset\?token=([A-Za-z0-9_-]{43})$/.exec(mail.link)?.[1];
    assert.ok(token, `link has a token: ${mail.link}`);
    assert.ok(mail.text.includes(mail.link));

    res = await app.inject({ method: 'POST', url: '/api/auth/reset/confirm', payload: { token: 'A'.repeat(43), newPassword: 'brand-new-pass-1' } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'reset_invalid');
    res = await app.inject({ method: 'POST', url: '/api/auth/reset/confirm', payload: { token, newPassword: 'short' } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'weak_password');

    res = await app.inject({ method: 'POST', url: '/api/auth/reset/confirm', payload: { token, newPassword: 'brand-new-pass-1' } });
    assert.equal(res.statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) })).statusCode, 401);
    await login(app, u.email, 'brand-new-pass-1');
    res = await app.inject({ method: 'POST', url: '/api/auth/reset/confirm', payload: { token, newPassword: 'another-pass-12' } });
    assert.equal(res.statusCode, 400, 'a reset link works once');

    // A second request within a minute sends nothing (no mailbox flooding), but answers the same.
    outbox.length = 0;
    res = await app.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email } });
    assert.deepEqual(res.json(), { ok: true });
    assert.equal(outbox.length, 0);

    // Expired links are rejected.
    await db.pool.query("UPDATE password_resets SET created_at = now() - interval '2 minutes'");
    await app.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email } });
    const token2 = /token=([A-Za-z0-9_-]{43})/.exec(outbox[0].link)[1];
    await db.pool.query("UPDATE password_resets SET expires_at = now() - interval '1 second' WHERE token_hash = $1", [hashToken(token2)]);
    res = await app.inject({ method: 'POST', url: '/api/auth/reset/confirm', payload: { token: token2, newPassword: 'another-pass-12' } });
    assert.equal(res.statusCode, 400);
  });

  test('PATCH /api/me updates the name', async () => {
    const u = await register(app);
    const res = await app.inject({ method: 'PATCH', url: '/api/me', headers: bearer(u.token), payload: { name: '  Новое\nимя ' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.name, 'Новое имя');
    const long = await app.inject({ method: 'PATCH', url: '/api/me', headers: bearer(u.token), payload: { name: 'x'.repeat(81) } });
    assert.equal(long.statusCode, 400);
  });

  test('DELETE /api/me requires the password and removes everything', async () => {
    const u = await register(app, { password: 'delete-me-pass-1' });
    await app.inject({
      method: 'POST',
      url: '/api/sync',
      headers: bearer(u.token),
      payload: { items: [{ key: 'settings', value: { level: 'B1' }, updatedAt: 1 }], reviews: [{ k: 'words:A1:you', r: 3, t: 5 }] },
    });
    let res = await app.inject({ method: 'DELETE', url: '/api/me', headers: bearer(u.token), payload: { password: 'wrong' } });
    assert.equal(res.statusCode, 403);
    res = await app.inject({ method: 'DELETE', url: '/api/me', headers: bearer(u.token) });
    assert.equal(res.statusCode, 403, 'password is required when the account has one');
    res = await app.inject({ method: 'DELETE', url: '/api/me', headers: bearer(u.token), payload: { password: 'delete-me-pass-1' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true });
    for (const table of ['users', 'sessions', 'kv', 'reviews', 'password_resets']) {
      const col = table === 'users' ? 'id' : 'user_id';
      const { rows } = await db.pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${col} = $1`, [u.user.id]);
      assert.equal(rows[0].n, 0, `${table} is empty for the deleted user`);
    }
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) })).statusCode, 401);
    // The email can be registered again.
    await register(app, { email: u.email });
  });

  test('security headers: CSP on API and errors, no X-Frame-Options, Telegram may frame the app', async () => {
    for (const url of ['/api/health', '/api/does-not-exist']) {
      const res = await app.inject({ method: 'GET', url });
      const csp = res.headers['content-security-policy'];
      assert.ok(csp, `CSP on ${url}`);
      assert.match(csp, /default-src 'self'/);
      assert.match(csp, /script-src 'self' https:\/\/telegram\.org/);
      assert.match(csp, /worker-src 'self' blob:/);
      assert.match(csp, /img-src 'self' data:/);
      assert.match(csp, /connect-src 'self'/);
      assert.match(csp, /object-src 'none'/);
      assert.match(csp, /frame-ancestors 'self' https:\/\/web\.telegram\.org/);
      assert.equal(res.headers['x-frame-options'], undefined);
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
    }
  });

  test('CSRF guard and CORS allow only configured origins', async () => {
    const strict = await makeApp(db, {
      env: { PUBLIC_URL: 'https://wordroom.example', ALLOWED_ORIGINS: 'https://owner.github.io' },
    });
    try {
      const csp = (await strict.inject({ method: 'GET', url: '/api/health' })).headers['content-security-policy'];
      assert.match(csp, /connect-src 'self' https:\/\/wordroom\.example/);
      const payload = { email: 'nobody@example.com', password: 'whatever-123' };
      let res = await strict.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: 'https://evil.example' }, payload });
      assert.equal(res.statusCode, 403);
      assert.equal(res.json().error.code, 'forbidden_origin');
      res = await strict.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: 'https://owner.github.io' }, payload });
      assert.equal(res.statusCode, 401);
      res = await strict.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: 'https://wordroom.example' }, payload });
      assert.equal(res.statusCode, 401);
      // Same host as the request, even when a TLS proxy makes the server see plain http.
      res = await strict.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: 'https://api.internal:8443', host: 'api.internal:8443' }, payload });
      assert.equal(res.statusCode, 401);
      res = await strict.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: 'null' }, payload });
      assert.equal(res.statusCode, 403);

      res = await strict.inject({
        method: 'OPTIONS',
        url: '/api/sync',
        headers: { origin: 'https://owner.github.io', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,authorization' },
      });
      assert.equal(res.headers['access-control-allow-origin'], 'https://owner.github.io');
      assert.equal(res.headers['access-control-allow-credentials'], 'true');
      res = await strict.inject({
        method: 'OPTIONS',
        url: '/api/sync',
        headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
      });
      assert.equal(res.headers['access-control-allow-origin'], undefined);
    } finally {
      await strict.close();
    }
  });

  test('login is rate limited to 10 per minute per IP', async () => {
    const limited = await makeApp(db, { config: { rateLimit: { global: 300, auth: 10 } } });
    try {
      const payload = { email: 'nobody@example.com', password: 'wrong-password' };
      const codes = [];
      for (let i = 0; i < 11; i++) {
        const res = await limited.inject({ method: 'POST', url: '/api/auth/login', payload, remoteAddress: '203.0.113.7' });
        codes.push(res.statusCode);
        if (i === 10) {
          assert.equal(res.json().error.code, 'rate_limited');
          assert.ok(res.headers['retry-after']);
        }
      }
      assert.deepEqual(codes, [...Array(10).fill(401), 429]);
      const otherIp = await limited.inject({ method: 'POST', url: '/api/auth/login', payload, remoteAddress: '203.0.113.8' });
      assert.equal(otherIp.statusCode, 401);
    } finally {
      await limited.close();
    }
  });
});
