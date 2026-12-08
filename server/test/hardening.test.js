// Second security review: rate-limit bypasses, per-account sign-in brake, auth before body parsing, per-user
// concurrency gate, cache headers, CSP upgrade only over https, sync losers beyond one page, reset-mail cap,
// SMTP without TLS, database timeouts. Each test pins down one fix.
import assert from 'node:assert/strict';
import net from 'node:net';
import { after, before, describe, test } from 'node:test';
import { buildApp, cspDirectives } from '../src/app.js';
import { HASH_CONCURRENCY, HASH_QUEUE, hashPassword, verifyPassword } from '../src/auth/password.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { toErrorResponse } from '../src/errors.js';
import { createKeyedLimiter, createLoginThrottle, rateLimitKey } from '../src/limits.js';
import { PAGE_BYTES } from '../src/routes/sync.js';
import { sendMail, tlsRequired } from '../src/smtp.js';
import { bearer, login, makeApp, register, setupTestDb, uniqueEmail, startRegistration, TEST_CODE } from './helpers.js';

const db = await setupTestDb();

describe('pure helpers', () => {
  test('rateLimitKey: IPv4 as is, IPv4-mapped as IPv4, IPv6 by /64', () => {
    assert.equal(rateLimitKey('203.0.113.7'), '203.0.113.7');
    assert.equal(rateLimitKey('::ffff:203.0.113.7'), '203.0.113.7');
    const a = rateLimitKey('2001:db8:1:2::1');
    assert.equal(a, '2001:db8:1:2::/64');
    assert.equal(rateLimitKey('2001:0DB8:0001:0002:ffff:eeee:dddd:cccc'), a, 'same /64, other notation');
    assert.equal(rateLimitKey('2001:db8:1:2:aaaa::3'), a);
    assert.equal(rateLimitKey('fe80::1%eth0'), 'fe80:0:0:0::/64', 'zone id dropped');
    assert.notEqual(rateLimitKey('2001:db8:1:3::1'), a, 'next /64 is another client');
    assert.equal(rateLimitKey('::1'), '0:0:0:0::/64');
    assert.equal(rateLimitKey('64:ff9b::192.0.2.1'), '64:ff9b:0:0::/64');
  });

  test('login throttle: blocks after max failures inside the window, reset clears, entries are bounded', () => {
    const t = createLoginThrottle({ max: 3, windowMs: 1000, maxEntries: 2 });
    for (let i = 0; i < 3; i++) {
      assert.equal(t.blockedFor('a', 100), 0);
      t.fail('a', 100 + i);
    }
    assert.ok(t.blockedFor('a', 200) > 0);
    assert.equal(t.blockedFor('a', 1200), 0, 'window over');
    t.fail('a', 1300);
    t.fail('a', 1300);
    t.fail('a', 1300);
    assert.ok(t.blockedFor('a', 1301) > 0);
    t.reset('a');
    assert.equal(t.blockedFor('a', 1302), 0);
    // Bounded memory: a flood of distinct keys never grows the map past maxEntries.
    for (let i = 0; i < 100; i++) t.fail(`k${i}`, 2000);
    for (let i = 0; i < 3; i++) t.fail('k99', 2000);
    assert.ok(t.blockedFor('k99', 2001) > 0, 'the newest entry survives');
  });

  test('keyed limiter: one at a time per key, a bounded queue, then 429 sync_busy; lanes are cleaned up', async () => {
    const gate = createKeyedLimiter({ concurrency: 1, queue: 1 });
    const order = [];
    let releaseA;
    const a = gate.run('u1', () => new Promise((r) => (releaseA = r)).then(() => order.push('a')));
    const b = gate.run('u1', async () => order.push('b'));
    await assert.rejects(gate.run('u1', async () => order.push('c')), (err) => err.statusCode === 429 && err.code === 'sync_busy');
    await gate.run('u2', async () => order.push('other key runs at once'));
    releaseA();
    await Promise.all([a, b]);
    assert.deepEqual(order, ['other key runs at once', 'a', 'b']);
    assert.equal(gate.size, 0);
    // A failing call releases its slot too.
    await assert.rejects(gate.run('u1', async () => { throw new Error('boom'); }));
    assert.equal(gate.size, 0);
  });

  test('password hashing: a few at once, a bounded queue, the rest 503 (thread pool stays free)', async () => {
    const total = HASH_CONCURRENCY + HASH_QUEUE + 5;
    const cheap = { N: 2 ** 10, r: 8, p: 1 };
    const results = await Promise.allSettled(Array.from({ length: total }, () => hashPassword('long enough 1', cheap)));
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(rejected.length, 5);
    assert.ok(rejected.every((r) => r.reason.statusCode === 503 && r.reason.code === 'unavailable'));
    assert.equal(await verifyPassword('long enough 1', results[0].value), true, 'the gate is free again');
  });

  test('CSP upgrade-insecure-requests only for an https PUBLIC_URL in production', () => {
    const csp = (env) => cspDirectives(loadConfig({ DATABASE_URL: 'postgres://x@y/z', ...env }));
    assert.ok('upgradeInsecureRequests' in csp({ NODE_ENV: 'production', PUBLIC_URL: 'https://wordroom.example' }));
    assert.ok(!('upgradeInsecureRequests' in csp({ NODE_ENV: 'production', PUBLIC_URL: 'http://localhost:8787' })));
    assert.ok(!('upgradeInsecureRequests' in csp({ NODE_ENV: 'production' })), 'docker compose on http://localhost');
    assert.ok(!('upgradeInsecureRequests' in csp({ NODE_ENV: 'development', PUBLIC_URL: 'https://wordroom.example' })));
  });

  test('database timeouts and overload answer 503, not 500', () => {
    for (const code of ['57014', '55P03', '53300']) {
      const [status, body] = toErrorResponse(Object.assign(new Error('canceling statement due to statement timeout'), { code }));
      assert.equal(status, 503);
      assert.equal(body.error.code, 'unavailable');
      assert.ok(!body.error.message.includes('statement'), 'no internals in the message');
    }
  });

  test('SMTP: TLS is required for every host but this machine, unless ?tls=optional', async () => {
    assert.equal(tlsRequired('smtp://smtp.example.com:587'), true);
    assert.equal(tlsRequired('smtp://relay.internal:25?tls=optional'), false);
    assert.equal(tlsRequired('smtp://127.0.0.1:1025'), false);
    assert.equal(tlsRequired('smtp://[::1]:1025'), false);
    assert.equal(tlsRequired('smtp://localhost:1025?tls=required'), true);

    // A server that offers no STARTTLS (as after a downgrade by a network attacker) gets no message.
    const commands = [];
    const server = net.createServer((socket) => {
      socket.write('220 plain ESMTP\r\n');
      socket.on('data', (chunk) => {
        for (const line of chunk.toString().split('\r\n').filter(Boolean)) {
          commands.push(line);
          if (line.startsWith('EHLO')) socket.write('250-plain\r\n250 8BITMIME\r\n');
          else if (line === 'QUIT') socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      await assert.rejects(
        sendMail(`smtp://127.0.0.1:${server.address().port}?tls=required`, {
          from: 'noreply@example.com',
          to: 'learner@example.com',
          subject: 'Сброс пароля',
          text: 'https://wordroom.example/#/reset?token=SECRET',
        }),
        /no TLS/,
      );
      assert.ok(!commands.some((c) => c.startsWith('MAIL') || c.startsWith('RCPT') || c === 'DATA'), commands.join('|'));
    } finally {
      server.close();
    }
  });
});

describe('hardening against a live database', { skip: db.skip }, () => {
  let app;
  const outbox = [];
  before(async () => {
    app = await makeApp(db, { onMail: (m) => outbox.push(m) });
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const sync = (a, token, payload) => a.inject({ method: 'POST', url: '/api/sync', headers: bearer(token), payload });

  test('per-IP limits cannot be dodged with a percent-encoded path or a new IPv6 address in the same /64', async () => {
    const limited = await makeApp(db, { config: { rateLimit: { global: 1000, auth: 2 } } });
    try {
      const payload = { email: 'nobody@example.com', password: 'wrong-password' };
      const send = (url, remoteAddress) => limited.inject({ method: 'POST', url, payload, remoteAddress });
      assert.equal((await send('/api/auth/login', '198.51.100.1')).statusCode, 401);
      assert.equal((await send('/%61pi/auth/login', '198.51.100.1')).statusCode, 401, 'the router decodes it to the login route');
      for (const url of ['/%61pi/auth/login', '/api/auth/logi%6e', '/api/auth/login']) {
        const res = await send(url, '198.51.100.1');
        assert.equal(res.statusCode, 429, url);
        assert.equal(res.json().error.code, 'rate_limited');
      }
      // The global API limit is keyed the same way.
      const glob = await makeApp(db, { config: { rateLimit: { global: 1, auth: 1000 } } });
      try {
        assert.equal((await glob.inject({ method: 'GET', url: '/api/words/search?q=a', remoteAddress: '198.51.100.2' })).statusCode, 200);
        assert.equal((await glob.inject({ method: 'GET', url: '/%61pi/words/search?q=a', remoteAddress: '198.51.100.2' })).statusCode, 429);
      } finally {
        await glob.close();
      }

      assert.equal((await send('/api/auth/login', '2001:db8:1:2::1')).statusCode, 401);
      assert.equal((await send('/api/auth/login', '2001:db8:1:2::ffff')).statusCode, 401);
      assert.equal((await send('/api/auth/login', '2001:db8:1:2:abcd::9')).statusCode, 429, 'same /64');
      assert.equal((await send('/api/auth/login', '2001:db8:1:3::1')).statusCode, 401, 'another /64');
    } finally {
      await limited.close();
    }
  });

  test('an account is refused after repeated failed sign-ins from any IP; a password reset lifts it', async () => {
    const braked = await makeApp(db, { env: { PUBLIC_URL: 'https://wordroom.example' }, config: { loginThrottle: { max: 3 } }, onMail: (m) => outbox.push(m) });
    try {
      const u = await register(braked, { email: uniqueEmail('brake') });
      const other = await register(braked, { email: uniqueEmail('brake') });
      const attempt = (email, password, i) =>
        braked.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password }, remoteAddress: `192.0.2.${i}` });
      for (let i = 1; i <= 3; i++) assert.equal((await attempt(u.email, 'wrong-password', i)).statusCode, 401);
      let res = await attempt(u.email.toUpperCase(), 'wrong-password', 4);
      assert.equal(res.statusCode, 429, 'any IP, any letter case');
      assert.equal(res.json().error.code, 'too_many_attempts');
      assert.ok(Number(res.headers['retry-after']) > 0);
      assert.equal((await attempt(u.email, u.password, 5)).statusCode, 429, 'even the right password: no oracle');
      assert.equal((await attempt(other.email, other.password, 6)).statusCode, 200, 'other accounts are not affected');
      // Unknown addresses are braked the same way (no hint about which accounts exist).
      for (let i = 1; i <= 3; i++) await attempt('ghost@example.com', 'wrong-password', 10 + i);
      assert.equal((await attempt('ghost@example.com', 'wrong-password', 20)).statusCode, 429);

      outbox.length = 0;
      await braked.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email } });
      await new Promise((r) => setImmediate(r));
      const token = new URL(outbox.at(-1).link.replace('/#/', '/')).searchParams.get('token');
      res = await braked.inject({ method: 'POST', url: '/api/auth/reset/confirm', payload: { token, newPassword: 'brand new pass 2' } });
      assert.equal(res.statusCode, 200);
      assert.equal((await attempt(u.email, 'brand new pass 2', 30)).statusCode, 200);
    } finally {
      await braked.close();
    }
  });

  test('authentication runs before the body is read: anonymous callers get 401 for any body', async () => {
    const huge = `{"items":[${'1,'.repeat(5_000_000)}1]}`; // ~10 MB, over the sync body limit
    for (const [method, url, payload] of [
      ['POST', '/api/sync', '{"items": [not json'],
      ['POST', '/api/sync', huge],
      ['DELETE', '/api/me', '{"password": '],
      ['PATCH', '/api/me', '[]'],
      ['POST', '/api/auth/password', '{'],
    ]) {
      const res = await app.inject({
        method,
        url,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${'A'.repeat(43)}` },
        payload,
      });
      assert.equal(res.statusCode, 401, `${method} ${url} ${payload.length}`);
      assert.equal(res.json().error.code, 'unauthorized');
    }
    // With a valid session the body is checked as before.
    const u = await register(app);
    const res = await app.inject({ method: 'POST', url: '/api/sync', headers: { ...bearer(u.token), 'content-type': 'application/json' }, payload: '{"items": [' });
    assert.equal(res.statusCode, 400);
  });

  test('a request must arrive within 2 minutes (no slowloris without a proxy)', () => {
    assert.equal(app.initialConfig.requestTimeout, 120_000);
  });

  test('bodies of routes other than sync are capped at 64 KB', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'a@example.com', password: 'x'.repeat(100_000) } });
    assert.equal(res.statusCode, 413);
    assert.equal(res.json().error.code, 'payload_too_large');
  });

  test('concurrent syncs of one account wait or get 429 sync_busy, never 5xx; other accounts are not held up', async () => {
    const u = await register(app);
    const v = await register(app);
    const items = (n, tag) => Array.from({ length: 500 }, (_, i) => ({ key: `p:words:${tag}${i}`, value: { n, pad: 'x'.repeat(200) }, updatedAt: 1000 + n }));
    const results = await Promise.all([
      ...Array.from({ length: 16 }, (_, n) => sync(app, u.token, { items: items(n, 'k') })),
      sync(app, v.token, { items: items(0, 'v') }),
    ]);
    const mine = results.slice(0, 16);
    for (const res of mine) {
      assert.ok([200, 429].includes(res.statusCode), `${res.statusCode} ${res.body.slice(0, 120)}`);
      if (res.statusCode === 429) assert.equal(res.json().error.code, 'sync_busy');
    }
    assert.ok(mine.some((r) => r.statusCode === 200));
    assert.ok(mine.some((r) => r.statusCode === 429), 'more than 1 + 3 concurrent syncs are refused');
    assert.equal(results[16].statusCode, 200, 'another account syncs normally');
    // The account stays consistent: every key holds the value of the newest accepted write.
    const accepted = mine.map((r, n) => (r.statusCode === 200 ? n : -1)).filter((n) => n >= 0);
    const { rows } = await db.pool.query("SELECT DISTINCT (value->>'n')::int AS n FROM kv WHERE user_id = $1", [u.user.id]);
    assert.deepEqual(rows.map((r) => r.n), [Math.max(...accepted)]);
  });

  test('API answers are no-store (tokens, user data, errors); dictionary lookups may be cached', async () => {
    const email = uniqueEmail('cache');
    await startRegistration(app, email);
    let res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, code: TEST_CODE, password: 'long enough 1' } });
    assert.equal(res.headers['cache-control'], 'no-store', 'register answer carries a token');
    const { token } = res.json();
    for (const url of ['/api/auth/me', '/api/sync', '/api/stats']) {
      res = await app.inject({ method: 'GET', url, headers: bearer(token) });
      assert.equal(res.statusCode, 200, url);
      assert.equal(res.headers['cache-control'], 'no-store', url);
    }
    res = await app.inject({ method: 'GET', url: '/api/auth/me' });
    assert.equal(res.statusCode, 401);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal((await app.inject({ method: 'GET', url: '/api/nope' })).headers['cache-control'], 'no-store');
    assert.equal((await app.inject({ method: 'GET', url: '/api/words/search?q=a' })).headers['cache-control'], 'public, max-age=3600');
    res = await app.inject({ method: 'GET', url: '/api/words/Z9:missing' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.headers['cache-control'], 'no-store', 'a miss is not cached');
  });

  test('stale losers beyond one page get a fresh rev and arrive through `more` instead of being dropped', async () => {
    const u = await register(app);
    const big = (i, updatedAt) => ({ key: `p:custom:big${i}`, value: { i, by: 'phone', blob: 'z'.repeat(60_000) }, updatedAt });
    let phoneCursor = 0;
    for (let part = 0; part < 2; part++) {
      const res = await sync(app, u.token, { since: phoneCursor, items: Array.from({ length: 50 }, (_, i) => big(part * 50 + i, 10)) });
      assert.equal(res.statusCode, 200);
      phoneCursor = res.json().rev;
    }
    // The laptop pulls everything, then (clock behind) edits all 100 keys with older timestamps.
    const laptop = await login(app, u.email, u.password);
    let since = 0;
    for (;;) {
      const page = (await app.inject({ method: 'GET', url: `/api/sync?since=${since}`, headers: bearer(laptop) })).json();
      since = page.rev;
      if (!page.more) break;
    }
    const losers = Array.from({ length: 100 }, (_, i) => ({ ...big(i, 5), value: { i, by: 'laptop', blob: 'y'.repeat(60_000) } }));
    let res = await sync(app, laptop, { since, items: losers });
    assert.equal(res.statusCode, 200);
    let body = res.json();
    assert.equal(body.accepted.items, 0);
    assert.ok(res.body.length < PAGE_BYTES + 128 * 1024, `${res.body.length} bytes`);
    assert.equal(body.more, true, 'not everything fit');
    const back = new Map(body.items.map((it) => [it.key, it]));
    assert.ok(back.size > 0 && back.size < 100);
    const overflow = 100 - back.size;
    since = body.rev;
    while (body.more) {
      body = (await app.inject({ method: 'GET', url: `/api/sync?since=${since}`, headers: bearer(laptop) })).json();
      for (const it of body.items) back.set(it.key, it);
      since = body.rev;
    }
    assert.equal(back.size, 100, 'every losing key came back');
    for (const it of back.values()) {
      assert.equal(it.value.by, 'phone');
      assert.equal(it.updatedAt, 10);
    }
    // The phone gets the bumped rows once more, unchanged (a no-op for a last-writer-wins client).
    const phone = (await app.inject({ method: 'GET', url: `/api/sync?since=${phoneCursor}`, headers: bearer(u.token) })).json();
    assert.equal(phone.items.length, overflow);
    assert.ok(phone.items.every((it) => it.value.by === 'phone' && it.updatedAt === 10));
  });

  test('reset mail: at most five per address per hour, whatever the number of IPs', async () => {
    const strict = await makeApp(db, { env: { PUBLIC_URL: 'https://wordroom.example' }, onMail: (m) => outbox.push(m) });
    try {
      const u = await register(strict, { email: uniqueEmail('flood') });
      await db.pool.query(
        `INSERT INTO password_resets (token_hash, user_id, created_at, expires_at)
         SELECT sha256(convert_to('t' || g || $2, 'UTF8')), $1, now() - make_interval(mins => 10 * g), now() + interval '10 minutes'
           FROM generate_series(1, 5) g`,
        [u.user.id, u.email],
      );
      outbox.length = 0;
      await strict.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email }, remoteAddress: '192.0.2.77' });
      await new Promise((r) => setImmediate(r));
      assert.equal(outbox.length, 0, 'five in the last hour: no sixth');
      await db.pool.query("UPDATE password_resets SET created_at = now() - interval '2 hours' WHERE user_id = $1", [u.user.id]);
      await strict.inject({ method: 'POST', url: '/api/auth/reset/request', payload: { email: u.email }, remoteAddress: '192.0.2.78' });
      await new Promise((r) => setImmediate(r));
      assert.equal(outbox.length, 1);
    } finally {
      await strict.close();
    }
  });

  test('a flood of health checks costs at most one database query per second', async () => {
    let queries = 0;
    let fail = false;
    const counting = {
      query: (...args) => {
        queries++;
        return fail ? Promise.reject(Object.assign(new Error('down'), { code: 'ECONNREFUSED' })) : db.pool.query(...args);
      },
      connect: () => db.pool.connect(),
    };
    const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_URL: db.databaseUrl, WEB_DIST: 'Z:/nonexistent/wordroom-web-dist' });
    const h = await buildApp({ config: cfg, pool: counting, logger: false });
    try {
      const all = await Promise.all(Array.from({ length: 50 }, () => h.inject({ method: 'GET', url: '/api/health' })));
      assert.ok(all.every((r) => r.statusCode === 200 && r.json().db === true));
      assert.equal(queries, 1);
      fail = true;
      await new Promise((r) => setTimeout(r, 1050));
      const down = await h.inject({ method: 'GET', url: '/api/health' });
      assert.equal(down.statusCode, 503);
      assert.deepEqual({ ...down.json(), version: 'x' }, { ok: false, db: false, version: 'x' });
      assert.equal(queries, 2);
    } finally {
      await h.close();
    }
  });

  test('the server pool bounds statements and idle transactions', async () => {
    const pool = createPool({ databaseUrl: db.databaseUrl }, { max: 1, statementTimeoutMs: 150 });
    try {
      const { rows } = await pool.query('SHOW statement_timeout');
      assert.equal(rows[0].statement_timeout, '150ms');
      await assert.rejects(pool.query('SELECT pg_sleep(1)'), (err) => err.code === '57014');
    } finally {
      await pool.end();
    }
  });
});
