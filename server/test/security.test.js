// Security and robustness review: CSRF, hostile input, sync edge cases, quotas, sessions, reset links,
// static path traversal. Each test pins down a fix from the backend review.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { MAX_SESSIONS_PER_USER } from '../src/auth/session.js';
import { hashToken } from '../src/auth/tokens.js';
import { inputProblem } from '../src/input.js';
import { MIGRATIONS_DIR, migrate } from '../src/migrations.js';
import { cleanName } from '../src/routes/schemas.js';
import { PAGE_BYTES } from '../src/routes/sync.js';
import { signInitData, validateInitData } from '../src/telegram.js';
import { bearer, login, makeApp, register, setupTestDb, uniqueEmail } from './helpers.js';

const db = await setupTestDb();
const DAY = 86_400_000;

describe('security review', { skip: db.skip }, () => {
  let app;
  const outbox = [];
  before(async () => {
    app = await makeApp(db, { onMail: (m) => outbox.push(m) });
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const sync = (token, payload) => app.inject({ method: 'POST', url: '/api/sync', headers: bearer(token), payload });

  describe('CSRF', () => {
    let strict;
    before(async () => {
      strict = await makeApp(db, { env: { PUBLIC_URL: 'https://wordroom.example', NODE_ENV: 'production' } });
    });
    after(async () => strict?.close());

    test('cookie-authenticated writes need a trusted Origin or Referer', async () => {
      const u = await register(strict);
      const cookies = { wr_session: u.token };
      const patch = (headers) =>
        strict.inject({ method: 'PATCH', url: '/api/me', cookies, headers, payload: { name: 'Имя' } });

      let res = await patch({});
      assert.equal(res.statusCode, 403, 'no Origin and no Referer');
      assert.equal(res.json().error.code, 'forbidden_origin');
      assert.equal((await patch({ referer: 'https://evil.example/page' })).statusCode, 403, 'foreign Referer');
      assert.equal((await patch({ referer: 'not a url' })).statusCode, 403);
      assert.equal((await patch({ origin: 'null' })).statusCode, 403, 'opaque origin');
      assert.equal((await patch({ origin: 'https://evil.example' })).statusCode, 403);
      assert.equal((await patch({ origin: 'http://localhost:5173' })).statusCode, 403, 'no localhost in production');
      assert.equal((await patch({ referer: 'https://wordroom.example/#/profile' })).statusCode, 200, 'own Referer');
      assert.equal((await patch({ origin: 'https://wordroom.example' })).statusCode, 200, 'own Origin');

      // Bearer tokens cannot be attached cross-site, so they need no Origin (Telegram, scripts).
      res = await strict.inject({ method: 'PATCH', url: '/api/me', headers: bearer(u.token), payload: { name: 'B' } });
      assert.equal(res.statusCode, 200);
      // Anonymous requests without Origin pass the guard (and fail on their own merits).
      res = await strict.inject({ method: 'POST', url: '/api/auth/login', payload: { email: u.email, password: 'wrong-pass-1' } });
      assert.equal(res.statusCode, 401);
      // A form post (text/plain), even with an empty body, never reaches a handler.
      res = await strict.inject({
        method: 'POST',
        url: '/api/auth/logout',
        cookies,
        headers: { 'content-type': 'text/plain', referer: 'https://wordroom.example/' },
        payload: '',
      });
      assert.equal(res.statusCode, 415);
    });
  });

  describe('hostile input never reaches PostgreSQL', () => {
    test('inputProblem finds NUL, lone surrogates (in keys too) and deep nesting', () => {
      assert.equal(inputProblem({ a: ['ok', { b: 'fine ё 😀' }] }), null);
      assert.equal(inputProblem({ a: 'x\u0000' }), 'nul');
      assert.equal(inputProblem({ 'k\u0000': 1 }), 'nul');
      assert.equal(inputProblem(['\ud800']), 'surrogate');
      assert.equal(inputProblem({ '\udc00': 1 }), 'surrogate');
      let deep = 1;
      for (let i = 0; i < 100_000; i++) deep = [deep];
      assert.equal(inputProblem(deep), 'depth', 'no stack overflow on 100k levels');
      let ok = 1;
      for (let i = 0; i < 20; i++) ok = { a: ok };
      assert.equal(inputProblem(ok), null);
    });

    test('sync answers 400 (not 500) for NUL, lone surrogates and deep values', async () => {
      const u = await register(app);
      let deep = 1;
      for (let i = 0; i < 40; i++) deep = [deep];
      const bad = [
        { items: [{ key: 'settings', value: { note: 'a\u0000b' }, updatedAt: 5 }] },
        { items: [{ key: 'p:words:a\u0000b', value: 1, updatedAt: 5 }] },
        { items: [{ key: 'settings', value: { note: 'x\ud800y' }, updatedAt: 5 }] },
        { items: [{ key: 'focus', value: deep, updatedAt: 5 }] },
        { reviews: [{ k: 'words:A1:you', r: 3, t: 5, mode: 'card\u0000' }] },
      ];
      for (const payload of bad) {
        const res = await sync(u.token, payload);
        assert.equal(res.statusCode, 400, JSON.stringify(payload).slice(0, 80));
        assert.equal(res.json().error.code, 'invalid_request');
      }
      const raw = await app.inject({
        method: 'POST',
        url: '/api/sync',
        headers: { ...bearer(u.token), 'content-type': 'application/json' },
        payload: `{"items":[{"key":"focus","updatedAt":5,"value":${'['.repeat(30_000)}${']'.repeat(30_000)}}]}`,
      });
      assert.equal(raw.statusCode, 400);
      assert.equal((await sync(u.token, { items: [{ key: 'settings', value: { note: 'ок 😀' }, updatedAt: 5 }] })).statusCode, 200);
    });

    test('auth, search and word lookup answer 400 for NUL; bad URLs use the API error shape', async () => {
      const nul = 'a\u0000b@example.com';
      for (const [url, payload] of [
        ['/api/auth/register', { email: nul, password: 'long-enough-1' }],
        ['/api/auth/login', { email: nul, password: 'long-enough-1' }],
        ['/api/auth/reset/request', { email: nul }],
      ]) {
        const res = await app.inject({ method: 'POST', url, payload });
        assert.equal(res.statusCode, 400, url);
      }
      assert.equal((await app.inject({ method: 'GET', url: '/api/words/search?q=%00' })).statusCode, 400);
      assert.equal((await app.inject({ method: 'GET', url: '/api/words/%00' })).statusCode, 400);
      const res = await app.inject({ method: 'GET', url: '/api/words/%ED%A0%80' });
      assert.equal(res.statusCode, 400);
      assert.deepEqual(Object.keys(res.json()), ['error']);
      assert.equal(res.json().error.code, 'invalid_request');
    });

    test('emails with header/SMTP metacharacters are refused; names are cut by code point', async () => {
      for (const email of ['a>b@example.com', 'a@example.com>x', '"a"@example.com', 'a,b@example.com', 'a\u0001@example.com']) {
        const res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, password: 'long-enough-1' } });
        assert.equal(res.statusCode, 400, email);
      }
      await register(app, { email: `o'brien+tag.${Date.now()}@example.co.uk` });
      const name = cleanName(`${'я'.repeat(79)}😀😀`);
      assert.equal(Array.from(name).length, 80);
      assert.ok(name.isWellFormed());
    });
  });

  describe('sync edge cases', () => {
    test('updatedAt or review time more than a day ahead is refused (clock_skew), nothing is stored', async () => {
      const u = await register(app);
      let res = await sync(u.token, {
        items: [
          { key: 'settings', value: { level: 'B1' }, updatedAt: Date.now() },
          { key: 'daily', value: { streak: 1 }, updatedAt: Date.now() + 2 * DAY },
        ],
      });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error.code, 'clock_skew');
      res = await sync(u.token, { reviews: [{ k: 'words:A1:you', r: 3, t: Date.now() + 2 * DAY }] });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error.code, 'clock_skew');
      const pulled = await app.inject({ method: 'GET', url: '/api/sync', headers: bearer(u.token) });
      assert.deepEqual(pulled.json(), { rev: 0, more: false, items: [], reviews: [] });
      // A few hours of drift is normal and accepted.
      res = await sync(u.token, { items: [{ key: 'daily', value: { streak: 1 }, updatedAt: Date.now() + 3_600_000 }] });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().accepted.items, 1);
    });

    test('equal updatedAt: the first value to reach the server wins and is sent back to the other device', async () => {
      const u = await register(app);
      const laptop = await login(app, u.email, u.password);
      const t = 1_700_000_000_000;
      let res = await sync(u.token, { since: 0, items: [{ key: 'p:words:A1:cat', value: { from: 'phone' }, updatedAt: t }] });
      assert.equal(res.json().accepted.items, 1);
      // The laptop has not pulled yet (since 0) and wrote the same key in the same millisecond.
      res = await sync(laptop, { since: 0, items: [{ key: 'p:words:A1:cat', value: { from: 'laptop' }, updatedAt: t }] });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().accepted.items, 0);
      assert.deepEqual(res.json().items, [{ key: 'p:words:A1:cat', value: { from: 'phone' }, updatedAt: t, deleted: false }]);
      // Same answer when the laptop's cursor is already past that row, and on a retry of the phone's own write.
      const cursor = res.json().rev;
      res = await sync(laptop, { since: cursor, items: [{ key: 'p:words:A1:cat', value: { from: 'laptop' }, updatedAt: t }] });
      assert.deepEqual(res.json().items, [{ key: 'p:words:A1:cat', value: { from: 'phone' }, updatedAt: t, deleted: false }]);
      assert.equal(res.json().rev, cursor);
      // Within one request, the later duplicate wins a tie.
      res = await sync(u.token, {
        items: [
          { key: 'p:words:A1:dog', value: { n: 1 }, updatedAt: t },
          { key: 'p:words:A1:dog', value: { n: 2 }, updatedAt: t },
        ],
      });
      const { rows } = await db.pool.query("SELECT value FROM kv WHERE user_id = $1 AND key = 'p:words:A1:dog'", [u.user.id]);
      assert.deepEqual(rows[0].value, { n: 2 });
    });

    test('pages are cut by bytes, not only by count; storing `rev` still never skips data', async () => {
      const u = await register(app);
      const big = (i) => ({ key: `p:custom:big${i}`, value: { i, blob: 'z'.repeat(60_000) }, updatedAt: 10 });
      for (let part = 0; part < 2; part++) {
        const res = await sync(u.token, { items: Array.from({ length: 60 }, (_, i) => big(part * 60 + i)) });
        assert.equal(res.statusCode, 200);
      }
      const other = await login(app, u.email, u.password);
      const seen = new Set();
      let since = 0;
      let pages = 0;
      for (;;) {
        const res = await app.inject({ method: 'GET', url: `/api/sync?since=${since}`, headers: bearer(other) });
        assert.equal(res.statusCode, 200);
        assert.ok(res.body.length < PAGE_BYTES + 128 * 1024, `page ${pages} is ${res.body.length} bytes`);
        const page = res.json();
        for (const item of page.items) {
          assert.equal(item.value.blob.length, 60_000);
          seen.add(item.key);
        }
        since = page.rev;
        pages++;
        if (!page.more) break;
      }
      assert.equal(seen.size, 120);
      assert.ok(pages >= 2, 'more than one page');

      // Stale losers sent back in a POST response are bounded the same way.
      const res = await sync(other, { since, items: Array.from({ length: 120 }, (_, i) => ({ ...big(i), updatedAt: 1 })) });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().accepted.items, 0);
      assert.ok(res.body.length < PAGE_BYTES + 128 * 1024);
      assert.ok(res.json().items.length > 0);
    });

    test('per-account quotas: keys, bytes and reviews; an account over quota can still shrink', async () => {
      const small = await makeApp(db, { config: { syncQuota: { keys: 5, bytes: 2000, reviews: 10 } } });
      try {
        const u = await register(small);
        const send = (payload) => small.inject({ method: 'POST', url: '/api/sync', headers: bearer(u.token), payload });
        let res = await send({ items: Array.from({ length: 5 }, (_, i) => ({ key: `p:words:k${i}`, value: i, updatedAt: 1 })) });
        assert.equal(res.statusCode, 200);
        res = await send({ items: [{ key: 'p:words:k5', value: 5, updatedAt: 1 }] });
        assert.equal(res.statusCode, 413);
        assert.equal(res.json().error.code, 'quota_exceeded');

        res = await send({ items: [{ key: 'p:words:k0', value: 'x'.repeat(3000), updatedAt: 2 }] });
        assert.equal(res.statusCode, 413, 'bytes over quota');
        await db.pool.query("UPDATE kv SET size = 5000 WHERE user_id = $1 AND key = 'p:words:k1'", [u.user.id]);
        res = await send({ items: [{ key: 'p:words:k1', value: 1, updatedAt: 3 }] });
        assert.equal(res.statusCode, 200, 'shrinking a value is allowed while over quota');
        res = await send({ items: [{ key: 'p:words:k2', deleted: true, updatedAt: 3 }] });
        assert.equal(res.statusCode, 200, 'deleting is allowed');

        res = await send({ reviews: Array.from({ length: 10 }, (_, i) => ({ k: 'words:A1:you', r: 3, t: i + 1 })) });
        assert.equal(res.statusCode, 200);
        res = await send({ reviews: [{ k: 'words:A1:you', r: 3, t: 100 }] });
        assert.equal(res.statusCode, 413);
        res = await send({ reviews: [{ k: 'words:A1:you', r: 3, t: 1 }] });
        assert.equal(res.statusCode, 200, 're-sending a known review is not growth');
      } finally {
        await small.close();
      }
    });

    test('kv.size is stored at write time; migration 002 backfills and is idempotent', async () => {
      const u = await register(app);
      await sync(u.token, { items: [{ key: 'focus', value: { note: 'привет' }, updatedAt: 1 }] });
      const { rows: [row] } = await db.pool.query("SELECT size FROM kv WHERE user_id = $1 AND key = 'focus'", [u.user.id]);
      assert.equal(row.size, Buffer.byteLength(JSON.stringify({ note: 'привет' })));

      await db.pool.query("UPDATE kv SET size = 0 WHERE user_id = $1 AND key = 'focus'", [u.user.id]);
      await db.pool.query(readFileSync(join(MIGRATIONS_DIR, '002_kv_size.sql'), 'utf8'));
      const { rows: [again] } = await db.pool.query("SELECT size FROM kv WHERE user_id = $1 AND key = 'focus'", [u.user.id]);
      assert.ok(again.size > 0, 'backfilled');
      assert.deepEqual(await migrate(db.pool), [], 'nothing left to apply');
    });
  });

  describe('sessions and password reset', () => {
    test('signing in again ends the session the request presented', async () => {
      const u = await register(app);
      // A browser always sends Origin with a POST; a cookie-carrying POST without it is refused (CSRF guard).
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        cookies: { wr_session: u.token },
        headers: { origin: 'http://localhost' },
        payload: { email: u.email, password: u.password },
      });
      assert.equal(res.statusCode, 200);
      assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) })).statusCode, 401);
      const fresh = res.json().token;
      assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(fresh) })).statusCode, 200);

      // A Bearer token of another account is left alone (it is not this browser's cookie).
      const other = await register(app);
      await app.inject({ method: 'POST', url: '/api/auth/login', headers: bearer(other.token), payload: { email: u.email, password: u.password } });
      assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(other.token) })).statusCode, 200);
    });

    test(`at most ${MAX_SESSIONS_PER_USER} sessions per account; the least recently used go first`, async () => {
      const u = await register(app);
      await db.pool.query("UPDATE sessions SET last_seen_at = now() + interval '1 hour' WHERE token_hash = $1", [hashToken(u.token)]);
      for (let i = 0; i < MAX_SESSIONS_PER_USER + 5; i++) await login(app, u.email, u.password);
      const { rows: [{ n }] } = await db.pool.query('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [u.user.id]);
      assert.equal(n, MAX_SESSIONS_PER_USER);
      assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(u.token) })).statusCode, 200, 'recently used session kept');
    });

    test('a reset link is never built from a foreign Host header', async () => {
      const u = await register(app, { email: uniqueEmail('reset') });
      outbox.length = 0;
      let res = await app.inject({ method: 'POST', url: '/api/auth/reset/request', headers: { host: 'evil.example' }, payload: { email: u.email } });
      assert.deepEqual(res.json(), { ok: true });
      assert.equal(outbox.length, 0, 'no PUBLIC_URL and a non-local host: no mail');
      res = await app.inject({ method: 'POST', url: '/api/auth/reset/request', headers: { host: 'localhost:8787' }, payload: { email: u.email } });
      assert.equal(outbox.length, 1);
      assert.match(outbox[0].link, /^http:\/\/localhost:8787\/#\/reset\?token=/);
    });

    test('a slow or failing mail server does not delay or change the answer', async () => {
      let release;
      const slow = await makeApp(db, {
        env: { PUBLIC_URL: 'https://wordroom.example' },
        mailer: { sendPasswordReset: () => new Promise((resolve, reject) => (release = () => reject(new Error('smtp down')))) },
      });
      try {
        const u = await register(slow);
        const started = Date.now();
        const res = await slow.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email } });
        assert.deepEqual(res.json(), { ok: true });
        assert.ok(Date.now() - started < 2000);
        assert.ok(release, 'mail was started');
        release();
      } finally {
        await slow.close();
      }
    });
  });

  test('Telegram: every field except hash is signed (including `signature`); replays older than 24 h fail', () => {
    const token = '123456:TEST-token';
    const now = Date.now();
    const fields = {
      auth_date: String(Math.floor(now / 1000) - 60),
      query_id: 'AAE',
      signature: 'abc',
      user: JSON.stringify({ id: 42, first_name: 'Ann' }),
    };
    const signed = signInitData(fields, token);
    assert.equal(validateInitData(signed, token, { now }).user.id, 42);
    const params = new URLSearchParams(signed);
    params.set('signature', 'changed');
    assert.throws(() => validateInitData(params.toString(), token, { now }), { reason: 'bad_hash' });
    assert.throws(() => validateInitData(signed, token, { now: now + 25 * 3600_000 }), { reason: 'expired' });
  });

  describe('static files', () => {
    let root;
    let staticApp;
    before(async () => {
      root = mkdtempSync(join(tmpdir(), 'wordroom-sec-'));
      mkdirSync(join(root, 'dist'));
      writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html><div id="app"></div>');
      writeFileSync(join(root, 'dist', '.env'), 'DOTFILE-SECRET');
      writeFileSync(join(root, 'secret.txt'), 'OUTSIDE-SECRET');
      staticApp = await makeApp(db, { env: { WEB_DIST: join(root, 'dist') } });
    });
    after(async () => {
      await staticApp?.close();
      rmSync(root, { recursive: true, force: true });
    });

    test('no path traversal out of web/dist and no dotfiles', async () => {
      for (const url of [
        '/../secret.txt',
        '/..%2fsecret.txt',
        '/%2e%2e/secret.txt',
        '/%2e%2e%2fsecret.txt',
        '/..%5csecret.txt',
        '/%2e%2e%5csecret.txt',
        '/a/..%2f..%2fsecret.txt',
        '/.env',
        '/%2eenv',
        '/..%00/secret.txt',
      ]) {
        const res = await staticApp.inject({ method: 'GET', url });
        assert.ok(!res.body.includes('SECRET'), `${url} leaked: ${res.statusCode}`);
        assert.ok([400, 403, 404, 200].includes(res.statusCode), url);
        if (res.statusCode === 200) assert.match(res.body, /<div id="app">/, `${url} may only fall back to the app`);
      }
    });
  });
});
