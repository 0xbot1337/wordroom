// The cabinet API: avatars (built-in and uploaded) and the settings of the daily Telegram message.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { mergeAccounts } from '../src/auth/merge.js';
import { withTransaction } from '../src/db.js';
import { MAX_PHOTO_BYTES, photoType } from '../src/routes/profile.js';
import { bearer, makeApp, register, setupTestDb, uniqueEmail } from './helpers.js';

const webp = (size = 200, fill = 1) => {
  const b = Buffer.alloc(size, fill);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(size - 8, 4);
  b.write('WEBPVP8 ', 8, 'latin1');
  return b;
};
const jpeg = (size = 200, fill = 2) => {
  const b = Buffer.alloc(size, fill);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};

describe('photoType', () => {
  test('knows WebP and JPEG by their first bytes and refuses everything else', () => {
    assert.equal(photoType(webp()), 'image/webp');
    assert.equal(photoType(jpeg()), 'image/jpeg');
    for (const bad of [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'),
      Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
      Buffer.from('GIF89a..................'),
      Buffer.from('RIFF1234WAVEfmt .........'),
      Buffer.from('<!doctype html>'),
      Buffer.alloc(0),
      Buffer.from([0xff, 0xd8]),
    ]) assert.equal(photoType(bad), null);
  });
});

const db = await setupTestDb();

describe('profile', { skip: db.skip }, () => {
  let app;
  let ann;
  let bob;
  let owner;
  const ownerEmail = uniqueEmail('owner');
  before(async () => {
    app = await makeApp(db, {
      testOwnerDigest: createHash('sha256').update(ownerEmail).digest('hex'),
      env: { TELEGRAM_BOT_TOKEN: '42:SECRET', TELEGRAM_BOT_MODE: 'webhook', PUBLIC_URL: 'https://wordroom.example' },
    });
    ann = await register(app);
    bob = await register(app);
    owner = await register(app, { email: ownerEmail });
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const call = (method, url, token, payload, headers = {}) =>
    app.inject({ method, url, payload, headers: { ...(token ? bearer(token) : {}), ...headers } });
  const upload = (token, bytes) => call('POST', '/api/profile/avatar', token, { image: bytes.toString('base64') });
  const photoOf = (user, token, headers) => call('GET', `/api/profile/avatar/${user.user.id}`, token, undefined, headers);

  test('needs an account', async () => {
    for (const [method, url, body] of [
      ['GET', '/api/profile'],
      ['PATCH', '/api/profile', { avatar: null }],
      ['POST', '/api/profile/avatar', { image: webp().toString('base64') }],
      ['GET', `/api/profile/avatar/${ann.user.id}`],
    ]) assert.equal((await call(method, url, null, body)).statusCode, 401, `${method} ${url}`);
  });

  test('a built-in avatar is part of the user object', async () => {
    assert.equal(ann.user.avatar, null);
    const res = await call('PATCH', '/api/profile', ann.token, { avatar: 'set:fox' });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().avatar, 'set:fox');
    assert.equal((await call('GET', '/api/auth/me', ann.token)).json().user.avatar, 'set:fox');
    assert.equal((await call('GET', '/api/auth/me', bob.token)).json().user.avatar, null);
    for (const avatar of ['photo:0123456789abcdef', 'set:', 'set:Fox', 'set:fox"><script>', 'https://evil.example/a.png', 5]) {
      assert.equal((await call('PATCH', '/api/profile', ann.token, { avatar })).statusCode, 400, String(avatar));
    }
    assert.equal((await call('GET', '/api/profile', ann.token)).json().avatar, 'set:fox');
  });

  test('an uploaded picture is stored and served to its owner only', async () => {
    const bytes = webp(5000);
    const res = await upload(ann.token, bytes);
    assert.equal(res.statusCode, 200, res.body);
    assert.match(res.json().user.avatar, /^photo:[0-9a-f]{16}$/);

    const mine = await photoOf(ann, ann.token);
    assert.equal(mine.statusCode, 200);
    assert.deepEqual(mine.rawPayload, bytes);
    assert.equal(mine.headers['content-type'], 'image/webp');
    assert.equal(mine.headers['x-content-type-options'], 'nosniff');
    assert.match(mine.headers['cache-control'], /^private, max-age=\d+$/);
    assert.match(mine.headers.vary, /Authorization/);
    const again = await photoOf(ann, ann.token, { 'if-none-match': mine.headers.etag });
    assert.equal(again.statusCode, 304);
    assert.equal(again.body, '');

    // Another learner cannot tell an existing picture from a missing one.
    const theirs = await photoOf(ann, bob.token);
    assert.equal(theirs.statusCode, 404);
    assert.equal(theirs.body, (await photoOf({ user: { id: 987654 } }, bob.token)).body);
    assert.equal(theirs.headers['cache-control'], 'no-store');
    assert.equal((await call('GET', '/api/profile/avatar/1e3', ann.token)).statusCode, 400);

    // The site owner needs the code from the mail, like everywhere in the panel.
    assert.equal((await photoOf(ann, owner.token)).json().error.code, 'admin_required');
    await db.pool.query("UPDATE sessions SET owner_until = now() + interval '5 minutes' WHERE user_id = $1", [owner.user.id]);
    assert.equal((await photoOf(ann, owner.token)).statusCode, 200);
  });

  test('refuses other types, big files and broken base64; the old picture stays', async () => {
    const before = (await call('GET', '/api/profile', ann.token)).json().avatar;
    let res = await upload(ann.token, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    assert.equal(res.statusCode, 415);
    assert.equal(res.json().error.code, 'photo_type');
    res = await upload(ann.token, jpeg(MAX_PHOTO_BYTES + 1));
    assert.equal(res.statusCode, 413);
    assert.equal(res.json().error.code, 'photo_too_large');
    assert.equal((await upload(ann.token, jpeg(200 * 1024))).statusCode, 413, 'cut off by the body limit');
    assert.equal((await call('POST', '/api/profile/avatar', ann.token, { image: 'data:image/webp;base64,AAAA' })).statusCode, 400);
    assert.equal((await call('GET', '/api/profile', ann.token)).json().avatar, before);

    res = await upload(ann.token, jpeg(MAX_PHOTO_BYTES));
    assert.equal(res.statusCode, 200, 'exactly 60 KB is fine');
    assert.notEqual(res.json().user.avatar, before);
    assert.equal((await photoOf(ann, ann.token)).headers['content-type'], 'image/jpeg');
  });

  test('choosing another avatar, or deleting the account, deletes the picture', async () => {
    const stored = async (id) => (await db.pool.query('SELECT count(*)::int n FROM user_photos WHERE user_id = $1', [id])).rows[0].n;
    assert.equal(await stored(ann.user.id), 1);
    assert.equal((await call('PATCH', '/api/profile', ann.token, { avatar: null })).json().avatar, null);
    assert.equal(await stored(ann.user.id), 0);
    assert.equal((await photoOf(ann, ann.token)).statusCode, 404);

    const leaving = await register(app);
    await upload(leaving.token, webp());
    assert.equal(await stored(leaving.user.id), 1);
    assert.equal((await call('DELETE', '/api/me', leaving.token, { password: leaving.password })).statusCode, 200);
    assert.equal(await stored(leaving.user.id), 0);
  });

  test('settings of the daily message', async () => {
    let res = await call('GET', '/api/profile', bob.token);
    assert.deepEqual(res.json().daily, { available: true, linked: false, on: true, hour: 17, tz: 'Europe/Minsk', blocked: false });

    await db.pool.query('UPDATE users SET telegram_id = 5001 WHERE id = $1', [bob.user.id]);
    res = await call('PATCH', '/api/profile', bob.token, { daily: { hour: 9, tz: 'Europe/Warsaw' } });
    assert.deepEqual(res.json().daily, { available: true, linked: true, on: true, hour: 9, tz: 'Europe/Warsaw', blocked: false });
    res = await call('PATCH', '/api/profile', bob.token, { daily: { on: false } });
    assert.deepEqual(res.json().daily, { available: true, linked: true, on: false, hour: 9, tz: 'Europe/Warsaw', blocked: false }, 'the hour is kept');

    await db.pool.query('UPDATE bot_prefs SET blocked_tg = 5001 WHERE user_id = $1', [bob.user.id]);
    assert.equal((await call('GET', '/api/profile', bob.token)).json().daily.blocked, true);
    assert.equal((await call('PATCH', '/api/profile', bob.token, { daily: { on: true } })).json().daily.blocked, false);

    for (const daily of [{ hour: 24 }, { hour: -1 }, { hour: 1.5 }, { tz: 'Mars/Base' }, { tz: "x'; DROP TABLE users" }, {}]) {
      assert.equal((await call('PATCH', '/api/profile', bob.token, { daily })).statusCode, 400, JSON.stringify(daily));
    }
    assert.equal((await call('GET', '/api/profile', ann.token)).json().daily.hour, 17, 'another learner is not affected');
  });

  test('merging accounts keeps the picture, /stop and the days already sent', async () => {
    const from = await register(app);
    const into = await register(app);
    await db.pool.query('UPDATE users SET telegram_id = 5002 WHERE id = $1', [from.user.id]);
    assert.equal((await upload(from.token, webp(300, 7))).statusCode, 200);
    await call('PATCH', '/api/profile', from.token, { daily: { on: false, hour: 8 } });
    await call('PATCH', '/api/profile', into.token, { daily: { on: true } });
    await db.pool.query("INSERT INTO bot_daily (user_id, day, state) VALUES ($1, '2026-12-01', 'sent')", [from.user.id]);
    await withTransaction(db.pool, (c) => mergeAccounts(c, from.user.id, into.user.id));
    const after = (await call('GET', '/api/profile', into.token)).json();
    assert.match(after.avatar, /^photo:/);
    assert.deepEqual([after.daily.on, after.daily.hour], [false, 8]);
    assert.deepEqual((await photoOf(into, into.token)).rawPayload, webp(300, 7));
    assert.equal((await db.pool.query('SELECT state FROM bot_daily WHERE user_id = $1', [into.user.id])).rows[0].state, 'sent');

    // The destination's own picture wins.
    const third = await register(app);
    await call('PATCH', '/api/profile', third.token, { avatar: 'set:owl' });
    await withTransaction(db.pool, (c) => mergeAccounts(c, into.user.id, third.user.id));
    assert.equal((await call('GET', '/api/profile', third.token)).json().avatar, 'set:owl');
    assert.equal((await photoOf(third, third.token)).statusCode, 404);
  });

  test('uploads are rate limited (last: the limit is per address)', async () => {
    const eve = await register(app);
    let last;
    for (let i = 0; i < 25; i++) last = await upload(eve.token, Buffer.from('nope'));
    assert.equal(last.statusCode, 429);
  });
});
