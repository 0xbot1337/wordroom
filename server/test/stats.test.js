import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';

const db = await setupTestDb();
const DAY = 86_400_000;

describe('stats', { skip: db.skip }, () => {
  let app;
  before(async () => {
    app = await makeApp(db);
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const stats = async (token, tz = 0) => {
    const res = await app.inject({ method: 'GET', url: `/api/stats?tz=${tz}`, headers: bearer(token) });
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  /** n reviews at local noon `daysAgo` days ago for a client whose getTimezoneOffset() is tz. */
  const reviewsOn = (daysAgo, n, tz, salt = 0) => {
    const localNow = Date.now() - tz * 60_000;
    const localNoon = Math.floor(localNow / DAY) * DAY - daysAgo * DAY + 12 * 3_600_000;
    const utc = localNoon + tz * 60_000;
    return Array.from({ length: n }, (_, i) => ({ k: `words:w${salt}-${daysAgo}-${i}`, r: 3, t: utc + i * 1000 }));
  };

  test('requires a session', async () => {
    assert.equal((await app.inject({ method: 'GET', url: '/api/stats' })).statusCode, 401);
  });

  test('empty account', async () => {
    const u = await register(app);
    const s = await stats(u.token);
    assert.equal(s.streak, 0);
    assert.equal(s.known, 0);
    assert.equal(s.learning, 0);
    assert.equal(s.totalReviews, 0);
    assert.equal(s.reviewsByDay.length, 90);
    assert.ok(s.reviewsByDay.every((d) => d.count === 0));
    assert.equal(s.reviewsByDay.at(-1).date, s.today.date);
  });

  test('streak counts consecutive local days with >= 10 reviews; counts come from kv', async () => {
    const u = await register(app);
    const tz = -180; // Moscow
    const reviews = [
      ...reviewsOn(0, 3, tz), // today: in progress, does not break the streak
      ...reviewsOn(1, 12, tz),
      ...reviewsOn(2, 10, tz),
      ...reviewsOn(3, 15, tz),
      ...reviewsOn(4, 4, tz), // too few: streak stops here
      ...reviewsOn(5, 20, tz),
      ...reviewsOn(120, 5, tz), // outside the 90-day window
    ];
    const items = [
      { key: 'p:words:A1:you', value: { status: 'known' }, updatedAt: 1 },
      { key: 'p:words:A1:house', value: { status: 'known' }, updatedAt: 1 },
      { key: 'p:phrasal:pv-give-up', value: { status: 'learning' }, updatedAt: 1 },
      { key: 'p:images:image:1', value: { status: 'review' }, updatedAt: 1 },
      { key: 'p:custom:1', value: { status: 'new' }, updatedAt: 1 },
      { key: 'p:words:A1:cat', deleted: true, updatedAt: 1 },
      { key: 'settings', value: { status: 'known' }, updatedAt: 1 },
    ];
    const res = await app.inject({ method: 'POST', url: '/api/sync', headers: bearer(u.token), payload: { items, reviews } });
    assert.equal(res.statusCode, 200);

    const s = await stats(u.token, tz);
    assert.equal(s.streak, 3);
    assert.equal(s.today.count, 3);
    assert.equal(s.totalReviews, 69);
    assert.equal(s.known, 2);
    assert.equal(s.learning, 2);
    const last = s.reviewsByDay.slice(-6).map((d) => d.count);
    assert.deepEqual(last, [20, 4, 15, 10, 12, 3]);
    assert.equal(s.reviewsByDay.reduce((a, d) => a + d.count, 0), 64);

    // Finishing today's goal extends the streak to include today.
    await app.inject({ method: 'POST', url: '/api/sync', headers: bearer(u.token), payload: { reviews: reviewsOn(0, 7, tz, 1) } });
    assert.equal((await stats(u.token, tz)).streak, 4);
  });

  test('the client streak from `daily` is used while it is current', async () => {
    const u = await register(app);
    const today = new Date(Date.now()).toISOString().slice(0, 10);
    await app.inject({
      method: 'POST',
      url: '/api/sync',
      headers: bearer(u.token),
      payload: { items: [{ key: 'daily', value: { date: today, goalMet: true, streak: 12, lastActiveDate: today }, updatedAt: 1 }] },
    });
    const s = await stats(u.token, 0);
    assert.equal(s.streak, 12);
  });

  test('validates tz', async () => {
    const u = await register(app);
    const res = await app.inject({ method: 'GET', url: '/api/stats?tz=9999', headers: bearer(u.token) });
    assert.equal(res.statusCode, 400);
  });
});
