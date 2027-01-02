import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createHash } from 'node:crypto';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';
import { checkPatch, undoPlan } from '../src/exam-edits.js';
const db = await setupTestDb();
after(() => db.teardown());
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
      assert.deepEqual(seen.json().items, [{ g: 'a5', i: 'x1', a: 'edit', v: 'v1', p: { q: 'We ___ tea.' }, b: { q: 'I ___ tea.' }, pv: 'v1', id: first.json().id }]);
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
      const last = `${out.json().id}:1`; // one decision is undone by now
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
  } finally { await app.close(); }
});

/** The owner's panel and one learner over an empty history. */
async function desk(app) {
  const { token, user } = await register(app), learner = await register(app);
  app.ownerDigest = createHash('sha256').update(user.email).digest('hex');
  await app.pg.query("UPDATE sessions SET owner_until=now()+interval '10 minutes' WHERE user_id=$1", [user.id]);
  const call = async (method, url, payload, t = token) => { const r = await app.inject({ method, url, headers: t ? bearer(t) : {}, ...(payload ? { payload } : {}) }); return { status: r.statusCode, ...r.json() }; };
  /** What the panel sends as `expect`: seenOf() of web/src/views/admin/exam-bank.js. */
  const seen = async (item) => { const list = (await call('GET', '/api/admin/exam-bank/ct')).edits.filter((e) => e.grp === 'a7' && e.item === item), n = list.filter((e) => e.undone_at).length; return list.length ? `${list[0].id}${n ? `:${n}` : ''}` : null; };
  const act = async (item, action, { fails = 200, ...x } = {}) => {
    const r = await call('POST', '/api/admin/exam-bank/edits', { exam: 'ct', group: 'a7', item, action, patch: action === 'edit' ? { answer: 0 } : null, source: action === 'edit' ? ITEM : null, version: 'v1', reason: 'Причина', expect: await seen(item), ...x });
    assert.equal(r.status, fails, JSON.stringify(r));
    return r.id;
  };
  return {
    act, seen,
    undo: async (id) => assert.equal((await call('POST', '/api/admin/exam-bank/undo', { id })).status, 200),
    site: async (item) => (await call('GET', '/api/exams/ct/edits', null, null)).items.find((x) => x.g === 'a7' && x.i === item) ?? null,
    panel: () => call('GET', '/api/admin/exam-bank/ct'),
    say: async (item, message, t = learner.token) => assert.equal((await call('POST', '/api/reports', { target: `ct/a7/${item}`, message, exam: { exam: 'ct', group: 'a7', item, category: 'key', version: 'v1' } }, t)).status, 200),
    open: async (item) => (await call('GET', '/api/admin/exam-bank/ct')).reports.filter((r) => r.item === item).map((r) => r.message),
  };
}

test('an edit stays in force under later decisions', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app), text = (id) => ({ p: { answer: 0 }, b: { answer: 1 }, pv: 'v1', id });
    const a = await d.act('A', 'edit');
    await d.act('A', 'recheck');
    await d.act('A', 'approve', { version: 'v2' });
    assert.deepEqual(await d.site('A'), { g: 'a7', i: 'A', a: 'approve', v: 'v2', ...text(a) });
    const b = await d.act('B', 'edit'), out = await d.act('B', 'exclude');
    assert.deepEqual(await d.site('B'), { g: 'a7', i: 'B', a: 'exclude', v: 'v1' });
    await d.act('B', 'restore', { version: 'v2' });
    assert.deepEqual(await d.site('B'), { g: 'a7', i: 'B', a: 'edit', v: 'v1', ...text(b) });
    await d.undo(out);
    assert.equal((await d.site('B')).id, b);
    await d.act('C', 'exclude'); await d.act('C', 'restore');
    assert.equal(await d.site('C'), null);
  } finally { await app.close(); }
});

test('an approval goes together with the edit it was given to', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app), one = await d.act('E', 'edit');
    await d.act('E', 'approve');
    await d.undo(one);
    assert.equal(await d.site('E'), null);
    // An earlier edit says nothing about the approved text: the later one is in force.
    const old = await d.act('E', 'edit'), two = await d.act('E', 'edit', { patch: { q: 'We ___ tea.' } });
    await d.act('E', 'approve');
    await d.undo(old);
    assert.deepEqual([(await d.site('E')).a, (await d.site('E')).id], ['approve', two]);
  } finally { await app.close(); }
});

test('undoing an edit leaves the task where it was before the edit', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app);
    // The approval had cancelled the exclusion: the task stays on the site, with the old text and without the approval.
    const e = await d.act('U', 'edit'); await d.act('U', 'exclude'); const ok = await d.act('U', 'approve');
    await d.undo(e);
    assert.equal(await d.site('U'), null);
    await d.undo(ok);
    assert.equal((await d.site('U')).a, 'exclude');
    // The edit itself had brought the task back: its old text was excluded and is excluded again.
    await d.act('V', 'exclude'); const fix = await d.act('V', 'edit'); await d.act('V', 'approve');
    await d.undo(fix);
    assert.equal((await d.site('V')).a, 'exclude');
  } finally { await app.close(); }
});

test('an approval of a later release outlives an old edit', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app), old = await d.act('W', 'edit');
    await d.act('W', 'approve', { version: 'v2' });
    await d.undo(old);
    assert.deepEqual(await d.site('W'), { g: 'a7', i: 'W', a: 'approve', v: 'v2' });
  } finally { await app.close(); }
});

test('an undo changes what the editor has seen', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app), first = await d.act('N', 'edit'), before = await d.seen('N');
    await d.undo(first);
    await d.act('N', 'edit', { expect: before, fails: 409 });
    assert.equal(await d.site('N'), null);
    // An undo of an older decision counts too.
    const one = await d.act('N', 'edit'); await d.act('N', 'exclude');
    const open = await d.seen('N');
    await d.undo(one);
    await d.act('N', 'restore', { expect: open, fails: 409 });
    await d.act('N', 'restore');
  } finally { await app.close(); }
});

test('undoPlan: every short history', () => {
  const V = 'v1', out = (rows) => rows.filter((r) => !r.undone_at).at(-1)?.action === 'exclude';
  const textAt = (rows) => rows.filter((r) => !r.undone_at && r.action === 'edit').at(-1)?.id ?? null;
  const apply = (rows, id, at) => { const p = undoPlan(rows, id); return rows.map((r) => (p.undo.includes(r.id) ? { ...r, undone_at: new Date(at) } : p.toReturn.includes(r.id) ? { ...r, action: 'restore' } : r)); };
  let seen = 0;
  const check = (rows, depth, names) => {
    for (const e of rows.filter((r) => !r.undone_at)) {
      const next = apply(rows, e.id, 100 - depth), at = rows.indexOf(e), name = `${names} undo ${e.id}`, later = rows.slice(at + 1).filter((r) => !r.undone_at);
      seen++;
      if (e.action === 'edit' && later.some((r) => r.action === 'edit')) assert.deepEqual([out(next), textAt(next)], [out(rows), textAt(rows)], name);
      else if (e.action === 'edit') assert.equal(out(next), out(rows) || out(rows.slice(0, at)), name);
      else assert.deepEqual(next.filter((r, i) => r !== rows[i]).map((r) => r.id), [e.id], name);
      // No approval stands over a text it was not given to.
      for (const a of next.filter((r) => !r.undone_at && r.action === 'approve')) assert.equal(textAt(next.slice(0, next.indexOf(a))), a.text, name);
      if (depth) check(next, depth - 1, name);
    }
  };
  const grow = (rows) => {
    check(rows, 2, rows.map((r) => r.action).join(' '));
    if (rows.length < 5) for (const action of ['edit', 'exclude', 'approve', 'restore']) grow([...rows, { id: String(rows.length + 1), action, version: V, created_at: new Date(rows.length + 1), undone_at: null, text: textAt(rows) }]);
  };
  grow([]);
  assert.ok(seen > 1000);
});

test('the panel gets the decisions of every task', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app), id = await d.act('OLD', 'edit');
    await app.pg.query("INSERT INTO exam_edits(exam,grp,item,action,version) SELECT 'ct','a8','n'||g,'approve','v' FROM generate_series(1,2000) g");
    assert.ok((await d.panel()).edits.some((e) => String(e.id) === id));
  } finally { await app.close(); }
});

test('remarks come back with an undone decision, and a new one after a decision is kept', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app);
    await d.say('R', 'Неправильный ключ'); await d.say('R', 'Ключ всё-таки другой');
    assert.deepEqual(await d.open('R'), ['Неправильный ключ']); // one open remark of a kind from one person
    const edit = await d.act('R', 'edit');
    assert.deepEqual(await d.open('R'), []);
    await d.say('R', 'Новый ключ тоже неверный');
    assert.deepEqual(await d.open('R'), ['Новый ключ тоже неверный']);
    await d.act('R', 'approve');
    await d.say('R', 'Неправильный ключ'); // the same words about the new text
    assert.deepEqual(await d.open('R'), ['Неправильный ключ']);
    await d.undo(edit);
    assert.deepEqual(await d.open('R'), ['Неправильный ключ', 'Новый ключ тоже неверный', 'Неправильный ключ']);
    // Undoing one decision leaves alone the remarks closed by another one.
    await d.say('S', 'Первое'); await d.act('S', 'edit'); await d.say('S', 'Второе');
    await d.undo(await d.act('S', 'exclude'));
    assert.deepEqual(await d.open('S'), ['Второе']);
    // A newer edit in force still answers the remark; without it the remark is open again.
    await d.say('T', 'Ключ'); const one = await d.act('T', 'edit'), two = await d.act('T', 'edit', { patch: { answer: 0, q: 'We ___ tea.' } });
    await d.undo(one);
    assert.deepEqual(await d.open('T'), []);
    await d.undo(two);
    assert.deepEqual(await d.open('T'), ['Ключ']);
    // The old text is back on the site: so is the remark on it, though the task has been returned since.
    await d.say('Q', 'Ключ'); const fix = await d.act('Q', 'edit'); await d.act('Q', 'exclude'); await d.act('Q', 'restore');
    await d.undo(fix);
    assert.deepEqual(await d.open('Q'), ['Ключ']);
    // An exclusion answers it only while it is in force.
    await d.say('P', 'Ключ'); const key = await d.act('P', 'edit'), gone = await d.act('P', 'exclude');
    await d.undo(key);
    assert.deepEqual(await d.open('P'), []);
    await d.undo(gone);
    assert.deepEqual(await d.open('P'), ['Ключ']);
  } finally { await app.close(); }
});

test('an old remark that names its variant is closed by a decision about the task', { skip: db.skip }, async () => {
  const app = await makeApp(db);
  try {
    const d = await desk(app);
    await app.pg.query("INSERT INTO material_reports(target,message,exam,grp,item,category) VALUES ('t','Старая','ct','a5','test:a7:O','key')");
    assert.deepEqual(await d.open('test:a7:O'), ['Старая']);
    const id = await d.act('O', 'edit');
    assert.deepEqual(await d.open('test:a7:O'), []);
    await d.undo(id);
    assert.deepEqual(await d.open('test:a7:O'), ['Старая']);
  } finally { await app.close(); }
});

test('the real result can be sent from an allowed front end', { skip: db.skip }, async () => {
  const origin = 'https://front.example', app = await makeApp(db, { env: { ALLOWED_ORIGINS: origin } });
  try {
    const r = await app.inject({ method: 'OPTIONS', url: '/api/exams/ct/real', headers: { origin, 'access-control-request-method': 'PUT' } });
    assert.equal(r.headers['access-control-allow-origin'], origin);
    assert.match(r.headers['access-control-allow-methods'], /\bPUT\b/);
  } finally { await app.close(); }
});
