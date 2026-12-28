// Groups of teachers: joining by code, what the teacher sees, tasks, leaving.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { weekOf } from '../src/routes/groups.js';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';

const db = await setupTestDb();
const today = new Date().toISOString().slice(0, 10);

test('the week of a member counts only the last days and survives broken values', () => {
  const w = weekOf({ days: { [today]: { reading: [100, 600_000], speaking: 'x' }, '2026-01-01': { reading: [1, 60_000] }, bad: 1 } });
  assert.deepEqual([w.days, w.minutes.reading, w.minutes.speaking], [[today], 10, 0]);
  assert.deepEqual(weekOf(null).days, []);
});

describe('groups', { skip: db.skip }, () => {
  let app; let teacher; let anna; let boris; let group;
  const call = async (method, url, { user = teacher, payload, status = 200 } = {}) => {
    const res = await app.inject({ method, url: `/api/groups${url}`, headers: user ? bearer(user.token) : {}, payload });
    assert.equal(res.statusCode, status, `${method} ${url}: ${res.statusCode} ${res.body}`);
    return res.json();
  };
  before(async () => {
    app = await makeApp(db);
    teacher = await register(app, { name: 'Учитель' });
    anna = await register(app, { name: 'Анна' });
    boris = await register(app, { name: 'Борис' });
  });
  after(() => app?.close());

  test('opens a group; only its owner sees it', async () => {
    await call('GET', '', { user: null, status: 401 });
    group = await call('POST', '', { payload: { name: ' 9 Б ' } });
    assert.match(group.code, /^[A-Z2-9]{8}$/);
    assert.equal(group.name, '9 Б');
    await call('GET', `/${group.id}`, { user: anna, status: 404 });
    await call('DELETE', `/${group.id}`, { user: anna, status: 404 });
  });

  test('a student looks, joins, does a task; the teacher sees the week without the mail', async () => {
    await call('POST', '/look', { user: anna, payload: { code: 'WRONGONE' }, status: 404 });
    assert.deepEqual(await call('POST', '/look', { user: anna, payload: { code: group.code.toLowerCase() } }), { name: '9 Б', teacher: 'Учитель' });
    assert.equal((await call('GET', `/${group.id}`)).members.length, 0);
    await call('POST', '/join', { user: anna, payload: { code: group.code } });
    await call('POST', '/join', { user: anna, payload: { code: group.code } });
    const sync = await app.inject({ method: 'POST', url: '/api/sync', headers: bearer(anna.token), payload: { since: 0, reviews: [{ k: 'words:A1:you', r: 3, t: Date.now(), mode: 'quiz', ms: 60_000 }], items: [{ key: 'theory', value: { days: { [today]: { reading: [200, 300_000] }, '2026-01-02': { reading: [1, 60_000] } } }, updatedAt: Date.now(), deleted: false }] } });
    assert.equal(sync.statusCode, 200, sync.body);
    const { id } = await call('POST', `/${group.id}/tasks`, { payload: { title: 'Тема', path: '/themes/shopping', due: today } });
    await call('POST', `/${group.id}/tasks`, { payload: { title: 'x', path: 'https://evil.example' }, status: 400 });
    await call('POST', `/${group.id}/tasks/${id}/done`, { user: boris, payload: { done: true }, status: 404 });
    const [mine] = (await call('GET', '', { user: anna })).joined;
    assert.deepEqual([mine.teacher, mine.tasks[0].title, mine.tasks[0].done], ['Учитель', 'Тема', false]);
    await call('POST', `/${group.id}/tasks/${id}/done`, { user: anna, payload: { done: true } });
    const seen = await call('GET', `/${group.id}`);
    assert.deepEqual([seen.members[0].name, seen.members[0].days, seen.members[0].minutes.reading, seen.members[0].minutes.vocab, seen.members[0].right, seen.members[0].done], ['Анна', 1, 5, 1, 100, [id]]);
    assert.ok(!JSON.stringify(seen).includes('@') && !JSON.stringify(seen).includes('A1:you'));
  });

  test('leaves, is removed, the group is closed', async () => {
    await call('POST', `/${group.id}/leave`, { user: anna, payload: {} });
    assert.deepEqual((await call('GET', `/${group.id}`)).members, []);
    await call('POST', '/join', { user: boris, payload: { code: group.code } });
    await call('DELETE', `/${group.id}/members/${boris.user.id}`);
    assert.deepEqual((await call('GET', '', { user: boris })).joined, []);
    await call('POST', '/join', { payload: { code: group.code }, status: 400 });
    await call('DELETE', `/${group.id}`);
    assert.deepEqual((await call('GET', '')).own, []);
  });
});
