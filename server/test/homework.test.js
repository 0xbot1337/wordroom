// Homework: the tutor's side (/api/admin/students/:id/homework) and the student's (/api/homework).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { tutorText } from '../src/daily-bot.js';
import { resultsOf } from '../src/routes/homework.js';
import { bearer, makeApp, register, setupTestDb, uniqueEmail } from './helpers.js';

const db = await setupTestDb();
const DAY = 86_400_000;
const isoDay = (n = 0) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const minutes = (ms) => Math.floor((ms - Date.UTC(2026, 0, 1)) / 60_000);

test('results made before the homework was set do not count, broken ones are skipped', () => {
  const now = Date.now();
  const work = (kind, ref) => ({ kind, ref, created_at: new Date(now - DAY) });
  const theory = {
    grammar: { 'g-1': { practice: { a: { ok: 4, total: 5, at: now }, b: { ok: 5, total: 5, at: now - 3 * DAY }, c: 'x' } } },
    speaking: { s: { done: now } },
    exams: { ct: { sets: { a5: { s1: [80, 8, 10, minutes(now)], s2: ['x'] } }, tests: { t1: { log: [[minutes(now), 30, 40, null, 60], [1, 40, 40, null, 60], null] } } } },
  };
  assert.deepEqual(resultsOf(work('grammar', 'g-1'), theory).map((r) => [r.ok, r.total]), [[4, 5]]);
  assert.equal(resultsOf(work('speaking', 's'), theory).length, 1);
  assert.deepEqual(resultsOf(work('topic', 'ct/a5'), theory).map((r) => [r.ok, r.total]), [[8, 10]]);
  assert.deepEqual(resultsOf(work('test', 'ct/t1'), theory).map((r) => [r.ok, r.total]), [[30, 40]]);
  for (const kind of ['grammar', 'speaking', 'topic', 'test', 'task']) {
    assert.deepEqual(resultsOf(work(kind, 'constructor/__proto__'), theory), []);
    assert.deepEqual(resultsOf(work(kind, 'g-1'), null), []);
  }
});

test('the daily message names homework and new words, and stays silent without them', () => {
  assert.equal(tutorText({ words: 0, homework: 0 }), '');
  assert.equal(tutorText(), '');
  assert.match(tutorText({ words: 3, homework: 2, due: '2026-12-30' }), /2 пункта, ближайшее до 30 декабря\. Новые слова от преподавателя: 3\./);
  assert.match(tutorText({ homework: 1, due: '2026-12-30', late: true }), /срок 30 декабря уже прошёл/);
});

describe('homework', { skip: db.skip }, () => {
  let app; let owner; let anna; let boris;
  const call = async (method, url, { user = owner, payload, status = 200 } = {}) => {
    const res = await app.inject({ method, url: `/api/${url}`, headers: user ? bearer(user.token) : {}, payload });
    assert.equal(res.statusCode, status, `${method} ${url}: ${res.statusCode} ${res.body}`);
    return res.json();
  };
  const url = (user, tail = '') => `admin/students/${user.user.id}/homework${tail}`;
  const set = (payload, over = {}) => call('POST', url(anna), { payload, ...over });
  const theory = (value) => call('POST', 'sync', { user: anna, payload: { since: 0, reviews: [], items: [{ key: 'theory', value, updatedAt: Date.now(), deleted: false }] } });

  before(async () => {
    const email = uniqueEmail('tutor');
    const out = [];
    app = await makeApp(db, { testOwnerDigest: createHash('sha256').update(email).digest('hex'), onMail: (m) => out.push(m) });
    owner = await register(app, { email, name: 'Репетитор' });
    anna = await register(app, { name: 'Анна' });
    boris = await register(app, { name: 'Борис' });
    await call('GET', url(anna), { status: 403 });
    await call('POST', 'admin/code', { payload: {} });
    await call('POST', 'admin/verify', { payload: { code: out.at(-1).code } });
  });
  after(async () => { await app?.close(); await db.teardown(); });

  test('only the tutor sets homework, and only with a material and a date to come', async () => {
    await call('POST', url(boris), { user: anna, payload: { kind: 'task', title: 'x' }, status: 403 });
    await call('GET', 'homework', { user: null, status: 401 });
    await set({ kind: 'grammar', title: 'Без материала' }, { status: 400 });
    await set({ kind: 'topic', ref: 'ct', title: 'Без темы' }, { status: 400 });
    await set({ kind: 'task', title: '   ' }, { status: 400 });
    await set({ kind: 'task', title: 'Поздно', due: isoDay(-5) }, { status: 400 });
    await call('POST', 'admin/students/999999999/homework', { payload: { kind: 'task', title: 'x' }, status: 404 });
  });

  test('the student sees it, does it on the site, and the tutor sees the result', async () => {
    await set({ kind: 'grammar', ref: '01-simple-tenses', title: 'Simple Tenses', need: 2, due: isoDay(3), note: 'К пятнице' });
    const { id: task } = await set({ kind: 'task', title: 'Напиши рассказ' });
    let mine = await call('GET', 'homework', { user: anna });
    assert.deepEqual(mine.items.map((h) => [h.kind, h.due, h.done_at, h.count]), [['grammar', isoDay(3), null, 0], ['task', null, null, 0]]);
    assert.deepEqual((await call('GET', 'homework', { user: boris })).items, []);

    await theory({ grammar: { '01-simple-tenses': { read: null, practice: { a: { ok: 4, total: 5, at: Date.now() } } } } });
    mine = await call('GET', 'homework', { user: anna });
    assert.deepEqual([mine.items[0].count, mine.items[0].done_at], [1, null]);
    await theory({ grammar: { '01-simple-tenses': { read: null, practice: { a: { ok: 4, total: 5, at: Date.now() }, b: { ok: 5, total: 5, at: Date.now() } } } } });
    const seen = (await call('GET', url(anna))).items.find((h) => h.kind === 'grammar');
    assert.ok(seen.done_at);
    assert.deepEqual([seen.count, seen.ok, seen.total], [2, 9, 10]);

    await call('POST', `homework/${task}`, { user: boris, payload: { done: true }, status: 404 });
    await call('POST', `homework/${seen.id}`, { user: anna, payload: { done: true }, status: 404 }); // found by results only
    await call('POST', `homework/${task}`, { user: anna, payload: { done: true } });
    assert.ok((await call('GET', url(anna))).items.every((h) => h.done_at));
    await call('POST', `homework/${task}`, { user: anna, payload: { done: false } });
    assert.equal((await call('GET', 'homework', { user: anna })).items[0].done_at, null);

    await call('DELETE', url(anna, `/${task}`));
    await call('DELETE', url(anna, `/${task}`), { status: 404 });
  });

  test('words the student has just added are new for the tutor, and the grammar route is visible', async () => {
    const put = (key, value) => ({ key, value, updatedAt: Date.now(), deleted: false });
    await call('POST', 'sync', { user: boris, payload: { since: 0, reviews: [], items: [
      put('p:custom:own-9', { status: 'new', en: 'to nail it', ru: 'справиться' }),
      put('p:words:A1:cat', { status: 'new', queued: Date.now() }),
      put('p:words:A1:reset', { status: 'new' }),
      put('theory', { route: { level: 'B1', steps: { '35.1.A1': [2, '2026-12-30', 5, 6], '1.1.A1': [-1, 0, 0, 0], bad: null } } }),
    ] } });
    const { words } = await call('POST', `admin/students/${boris.user.id}/words`, { payload: { days: 7 } });
    assert.deepEqual(words.map((w) => [w.key, w.waiting]).sort(), [['custom:own-9', true], ['words:A1:cat', true]]);
    assert.equal((await call('GET', `admin/students/${boris.user.id}/pick`)).total, 2);
    const { route } = await call('GET', `admin/students/${boris.user.id}`);
    assert.deepEqual(route, { level: 'B1', steps: [{ id: '35.1.A1', stage: 2, ok: 5, total: 6 }] });
  });
});
