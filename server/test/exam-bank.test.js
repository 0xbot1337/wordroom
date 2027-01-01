import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';
import { checkPatch } from '../src/exam-edits.js';
const db = await setupTestDb();
const ITEM = { type: 'choice', q: 'I ___ tea.', options: ['likes', 'like'], answer: 1, why: 'После I форма без -s.' };

test('a change must leave a working task', () => {
  assert.equal(checkPatch({ q: 'We ___ tea.' }, ITEM), null);
  for (const p of [{}, { id: 'x' }, { q: ' ' }, { answer: 5 }, { options: ['a', 'A '] }, { options: ['a'] }, { level: 'x' }, { sk: [] }]) assert.ok(checkPatch(p, ITEM), JSON.stringify(p));
  assert.ok(checkPatch({ answers: [] }, { type: 'write', answers: ['a'] }));
});

test('moderation of exam tasks', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const { token, user } = await register(app), other = await register(app);
    const call = (method, url, payload, t = token) => app.inject({ method, url, headers: t ? bearer(t) : {}, ...(payload ? { payload } : {}) });
    const edit = (x, t) => call('POST', '/api/admin/exam-bank/edits', { exam: 'ct', group: 'a5', item: 'x1', action: 'edit', patch: { q: 'We ___ tea.' }, source: ITEM, version: 'v1', reason: 'Понятнее', expect: null, ...x }, t);
    for (const [m, u] of [['GET', '/api/admin/exam-bank/ct'], ['GET', '/api/admin/exam-bank/ct/stats'], ['GET', '/api/admin/exam-bank/ct/calibration']]) assert.ok([401, 403].includes((await call(m, u)).statusCode), u);
    assert.equal((await edit({})).statusCode, 403);
    app.ownerDigest = createHash('sha256').update(user.email).digest('hex');
    return await owner();
    async function owner() {
      const { rows: [me] } = await app.pg.query('SELECT id FROM users WHERE id=$1', [user.id]);
      await app.pg.query("UPDATE sessions SET owner_until=now()+interval '10 minutes' WHERE user_id=$1", [me.id]);
      const first = await edit({});
      assert.equal(first.statusCode, 200, first.body);
      assert.equal((await edit({}, other.token)).statusCode, 403);
      assert.equal((await edit({})).statusCode, 409); // the second panel has not seen the first change
      assert.equal((await edit({ expect: first.json().id, reason: '' })).statusCode, 400);
      assert.equal((await edit({ expect: first.json().id, patch: { answer: 9 } })).statusCode, 400);
      const seen = await call('GET', '/api/exams/ct/edits', null, null);
      assert.deepEqual(seen.json().items, [{ g: 'a5', i: 'x1', a: 'edit', v: 'v1', p: { q: 'We ___ tea.' }, b: { q: 'I ___ tea.' } }]);
      assert.equal((await app.inject({ method: 'GET', url: '/api/exams/ct/edits', headers: { 'if-none-match': seen.headers.etag } })).statusCode, 304);
      const out = await edit({ action: 'exclude', patch: null, expect: first.json().id });
      assert.equal(out.statusCode, 200, out.body);
      assert.equal((await call('GET', '/api/exams/ct/edits', null, null)).json().items[0].a, 'exclude');
      assert.equal((await call('POST', '/api/admin/exam-bank/undo', { id: out.json().id })).statusCode, 200);
      assert.equal((await call('POST', '/api/admin/exam-bank/undo', { id: out.json().id })).statusCode, 409);
      assert.equal((await call('GET', '/api/exams/ct/edits', null, null)).json().items[0].a, 'edit');
      // Reports: a category, no duplicates from one person, closed by a decision.
      const say = (t) => call('POST', '/api/reports', { target: 'Экзамен · ct/a5', message: `Неправильный ключ ${Math.random()}`, exam: { exam: 'ct', group: 'a5', item: 'x1', category: 'key', version: 'v1' } }, t);
      await say(other.token); await say(other.token);
      assert.equal((await call('GET', '/api/admin/exam-bank/ct')).json().reports.length, 1);
      assert.equal((await call('POST', '/api/reports', { target: 'x', message: 'abc', exam: { exam: 'ct', group: 'a5', item: 'x1', category: 'nope' } }, other.token)).statusCode, 400);
      const last = (await call('GET', '/api/admin/exam-bank/ct')).json().edits[0].id;
      assert.equal((await edit({ action: 'approve', patch: null, reason: '', expect: last })).statusCode, 200);
      assert.equal((await call('GET', '/api/admin/exam-bank/ct')).json().reports.length, 0);
      // Answers of learners: the first one of each, broken rows do no harm.
      const rows = [[10, 'a5', 'x1', 0, 'g.article', 2, 0, 9, 0, 'p', 0, 2, 'v1'], [20, 'a5', 'x1', 1, 'g.article', 2, 0, 9, 1, 'p', 0, 2, 'v1'], ['m', 21, 'a5', 'x1', 'rule'], null, 5];
      const sent = await call('POST', '/api/sync', { since: 0, items: [{ key: 'prep:ct:log:abcd1234:1', value: { v: 1, rows }, updatedAt: Date.now() }, { key: 'prep:ct:plan', value: { v: 1 }, updatedAt: Date.now() }], reviews: [] }, other.token);
      assert.equal(sent.statusCode, 200, sent.body);
      await app.pg.query(`INSERT INTO users(email,name) SELECT 'u'||g||'@example.com','u' FROM generate_series(1,9) g`);
      await app.pg.query(`INSERT INTO kv(user_id,key,value,updated_at,rev,deleted) SELECT u.id,k.key,k.value,k.updated_at,k.rev,false FROM users u, kv k WHERE k.key='prep:ct:log:abcd1234:1' AND u.email LIKE 'u%@example.com' AND u.id<>k.user_id ON CONFLICT DO NOTHING`);
      const stats = await call('GET', '/api/admin/exam-bank/ct/stats');
      assert.equal(stats.statusCode, 200, stats.body);
      assert.equal(stats.json().items[0].right_n, 0); assert.ok(stats.json().items[0].n >= 9); assert.deepEqual(Object.keys(stats.json().items[0].chosen), ['0']);
      assert.equal((await call('POST', '/api/sync', { since: 0, items: [{ key: 'prep:../x', value: {}, updatedAt: 1 }], reviews: [] }, other.token)).statusCode, 400);
      // Real results: consent is required, the owner sees nothing until there are ten, deletion works.
      const real = { score: 70, lo: 60, mid: 68, hi: 76, variants: 3, year: 2027, consent: true };
      assert.equal((await call('PUT', '/api/exams/ct/real', { ...real, consent: false }, other.token)).statusCode, 400);
      assert.equal((await call('PUT', '/api/exams/ct/real', real, other.token)).statusCode, 200);
      assert.deepEqual((await call('GET', '/api/admin/exam-bank/ct/calibration')).json(), { n: 1, min: 10 });
      assert.equal((await call('DELETE', '/api/exams/ct/real', null, other.token)).statusCode, 200);
      assert.equal((await call('GET', '/api/admin/exam-bank/ct/calibration')).json().n, 0);
    }
  } finally { await app.close(); await db.teardown(); }
});
