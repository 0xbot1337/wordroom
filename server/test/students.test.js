// /api/admin/students — the tutor's view of the students, and /api/teacher-words — the student's side of it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { bearer, makeApp, register, setupTestDb, uniqueEmail } from './helpers.js';

const db = await setupTestDb();
const DAY = 86_400_000;
const isoDay = (n = 0) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
const item = (over = {}) => ({ status: 'learning', card: { lapses: 0 }, fav: false, hard: false, firstSeen: isoDay(1), ...over });

describe('students', { skip: db.skip }, () => {
  let app; let owner; let anna; let boris;
  const call = async (method, url, { user = owner, payload, status = 200 } = {}) => {
    const res = await app.inject({ method, url: `/api/${url}`, headers: user ? bearer(user.token) : {}, payload });
    assert.equal(res.statusCode, status, `${method} ${url}: ${res.statusCode} ${res.body}`);
    return res.json();
  };
  const sync = (user, values, reviews = []) => call('POST', 'sync', {
    user,
    payload: { since: 0, reviews, items: Object.entries(values).map(([key, value]) => ({ key, value, updatedAt: Date.now(), deleted: value === null })) },
  });
  const words = (user, payload = {}) => call('POST', `admin/students/${user.user.id}/words`, { payload });
  const keysOf = (res) => res.words.map((w) => w.key);

  before(async () => {
    const email = uniqueEmail('tutor');
    const out = [];
    app = await makeApp(db, { testOwnerDigest: createHash('sha256').update(email).digest('hex'), onMail: (m) => out.push(m) });
    owner = await register(app, { email, name: 'Репетитор' });
    anna = await register(app, { name: 'Анна' });
    boris = await register(app, { name: 'Борис' });
    await call('GET', 'admin/students', { status: 403 }); // the owner's session without the code from the mail
    await call('POST', 'admin/code', { payload: {} });
    await call('POST', 'admin/verify', { payload: { code: out.at(-1).code } });
    await db.pool.query(`INSERT INTO words(id, en, ru, level, pos, ipa, ex, details) VALUES
      ('A1:cat','cat','кошка','A1','noun','kæt','The cat is here.',NULL),
      ('B1:improve','improve','улучшать; улучшаться','B2','verb','ɪmˈpruːv','','{"examples":[{"en":"We improve it.","ru":"Мы это улучшаем."}]}'),
      ('A2:trip','trip','поездка','A2','noun','trɪp','A long trip.',NULL)`);
    const now = Date.now();
    await sync(anna, {
      settings: { level: 'B1', dailyNew: 12, dailyReviews: 60, name: 'Анна', placement: { level: 'B1', vocab: 3200 } },
      daily: { date: isoDay(), newDone: 3, reviewsDone: 8, minutes: 12, goalMet: true, streak: 6, lastActiveDate: isoDay() },
      focus: { quickNote: 'SECRET focus note' },
      theory: {
        grammar: { '01-simple-tenses': { read: now, practice: { e1: { ok: 7, total: 10, at: now }, e2: { ok: 1, total: 'x' } } }, '02-empty': { read: null, practice: {} } },
        speaking: { travel: { done: now } },
        exams: { ct: {
          sets: { a1: { s1: [90, 9, 10, 500_000], s2: [70, 6, 10, 510_000] }, a2: { s1: ['x', 1, 2, 3] } },
          wrong: { a1: { i1: 510_000, i2: -510_001 } },
          tests: { t1: { best: [31, 40, 78, 511_000], log: [[511_000, 31, 40, 78, 60]] }, t2: { best: 'SECRET' } },
        } },
        path: { goal: 'work', history: [{ text: 'SECRET path answer' }] },
      },
      'p:words:A1:cat': item({ notes: { memory: 'SECRET memory note' }, card: { lapses: 5 }, hard: true, firstSeen: isoDay(40) }),
      'p:words:B1:improve': item({ status: 'review', firstSeen: isoDay(2) }),
      'p:words:A2:trip': item({ status: 'known', firstSeen: isoDay(12) }),
      'p:phrasal:pv-give-up': item({ firstSeen: isoDay(0) }),
      'p:colloc:c:make-a-decision': item({ status: 'known', firstSeen: null }),
      'p:custom:own-1': item({ en: 'ёлка-word', ru: 'ёлка', pos: 'noun', example: 'My own example.', firstSeen: isoDay(20), notes: { personalExample: 'SECRET own note' } }),
      'p:words:A1:reset': item({ status: 'new', firstSeen: null }),
      'de:Haus:noun': { status: 'known', card: null, notes: { memory: 'SECRET german note' } },
    }, [
      { k: 'words:A1:cat', r: 1, t: now - 1000, mode: 'type', ms: 900 },
      { k: 'words:A1:cat', r: 1, t: now - 2 * DAY, mode: 'type', ms: 900 },
      { k: 'words:B1:improve', r: 3, t: now - 2000, mode: 'card', ms: 900 },
      { k: 'words:B1:improve', r: 3, t: now - 30 * DAY, mode: 'card', ms: 900 },
    ]);
  });
  after(async () => { await app?.close(); await db.teardown(); });

  test('only the owner with the code gets in', async () => {
    const id = anna.user.id;
    for (const [method, url, payload] of [
      ['GET', 'admin/students'], ['GET', `admin/students/${id}`], ['POST', `admin/students/${id}/words`, {}],
      ['GET', `admin/students/${id}/pick`], ['GET', `admin/students/${id}/folders`], ['GET', `admin/students/${id}/folders/1`],
      ['POST', `admin/students/${id}/lesson`, { keys: ['words:A1:cat'], date: isoDay() }],
      ['GET', `admin/students/${id}/assigned`], ['POST', `admin/students/${id}/assigned`, { words: [{ en: 'x', ru: 'x' }] }],
      ['DELETE', `admin/students/${id}/assigned/1`],
    ]) {
      await call(method, url, { user: null, payload, status: 401 });
      await call(method, url, { user: anna, payload, status: 403 });
    }
    await call('GET', `admin/students/${owner.user.id}`, { status: 404 });
    await call('GET', 'admin/students/999999999', { status: 404 });
    await call('GET', 'admin/students/abc', { status: 400 });
  });

  test('list: counters, search, sorting and recount after a new sync', async () => {
    const list = await call('GET', 'admin/students?tz=0');
    assert.equal(list.total, 2);
    const row = list.students.find((s) => s.id === anna.user.id);
    assert.deepEqual([row.known, row.learning, row.fresh, row.reviews, row.streak], [2, 4, 2, 3, 6]);
    assert.ok(Date.now() - new Date(row.active).getTime() < 60_000);
    assert.ok(!('password_hash' in row));
    assert.deepEqual((await call('GET', `admin/students?q=${encodeURIComponent('анн')}`)).students.map((s) => s.name), ['Анна']);
    assert.deepEqual((await call('GET', 'admin/students?sort=known')).students.map((s) => s.name), ['Анна', 'Борис']);
    assert.deepEqual((await call('GET', 'admin/students?sort=name')).students.map((s) => s.name), ['Анна', 'Борис']);
    await call('GET', 'admin/students?sort=password', { status: 400 });
    await sync(boris, { 'p:words:A1:cat': item({ status: 'known' }), 'p:words:A2:trip': item() });
    const after = (await call('GET', 'admin/students?sort=fresh')).students;
    assert.deepEqual(after.map((s) => [s.name, s.known, s.learning, s.fresh]), [['Борис', 1, 1, 2], ['Анна', 2, 4, 2]]);
    await sync(boris, { 'p:words:A1:cat': null });
    const again = (await call('GET', 'admin/students')).students.find((s) => s.name === 'Борис');
    assert.deepEqual([again.known, again.learning, again.fresh], [0, 1, 1]);
  });

  test('overview: goal, activity, levels, results and weak words without private texts', async () => {
    const o = await call('GET', `admin/students/${anna.user.id}?tz=0`);
    assert.equal(o.level, 'B1');
    assert.deepEqual(o.goal, { id: 'work', dailyNew: 12, dailyReviews: 60 });
    assert.deepEqual(o.placement, { level: 'B1', vocab: 3200 });
    assert.equal(o.streak, 6);
    assert.equal(o.today.goalMet, true);
    assert.equal(o.days.length, 90);
    assert.deepEqual(o.days.at(-1), { date: isoDay(), reviews: 2, wrong: 1, fresh: 1 });
    assert.equal(o.days.reduce((n, d) => n + d.reviews, 0), 4);
    // The level comes from the dictionary, not from the id: «B1:improve» is a B2 word now.
    assert.deepEqual(o.levels.map((l) => [l.level, l.known, l.learning]), [['A1', 0, 1], ['A2', 1, 0], ['B1', 0, 0], ['B2', 0, 1], ['C1', 0, 0], ['C2', 0, 0]]);
    assert.deepEqual(o.collections.de, { known: 1, learning: 0, hard: 0 });
    assert.equal(o.collections.custom.learning, 1);
    assert.equal(o.grammar.length, 1);
    assert.deepEqual([o.grammar[0].id, o.grammar[0].ok, o.grammar[0].total, o.grammar[0].exercises], ['01-simple-tenses', 7, 10, 1]);
    assert.equal(o.speaking[0].id, 'travel');
    const at = (minutes) => Date.UTC(2026, 0, 1) + minutes * 60_000;
    assert.deepEqual(o.exams, [{
      id: 'ct',
      topics: [{ id: 'a1', sets: 2, average: 80, mistakes: 1, wrong: ['i1'], at: at(510_000) }],
      tests: [{ id: 't1', points: 31, max: 40, scaled: 78, at: at(511_000) }],
    }]);
    assert.equal(o.weak[0].key, 'words:A1:cat');
    assert.deepEqual([o.weak[0].lapses, o.weak[0].fails], [5, 2]);
    assert.doesNotMatch(JSON.stringify(o), /SECRET/);
  });

  test('words: filters, search, sorting', async () => {
    const all = await words(anna);
    assert.equal(all.total, 6); // the reset word has nothing to show
    assert.doesNotMatch(JSON.stringify(all), /SECRET/);
    assert.equal(all.words[0].key, 'phrasal:pv-give-up');
    assert.equal(all.words[0].en, 'give up');
    assert.deepEqual(keysOf(await words(anna, { days: 7 })), ['phrasal:pv-give-up', 'words:B1:improve']);
    assert.deepEqual(keysOf(await words(anna, { days: 14 })), ['phrasal:pv-give-up', 'words:B1:improve', 'words:A2:trip']);
    assert.equal((await words(anna, { days: 30 })).total, 4);
    assert.equal((await words(anna, { status: 'learning' })).total, 4);
    assert.deepEqual(keysOf(await words(anna, { status: 'known', source: 'dict' })), ['words:A2:trip', 'colloc:c:make-a-decision']);
    assert.deepEqual(keysOf(await words(anna, { status: 'hard' })), ['words:A1:cat']);
    const own = (await words(anna, { source: 'own' })).words;
    assert.deepEqual([own.length, own[0].en, own[0].ru, own[0].ex], [1, 'ёлка-word', 'ёлка', 'My own example.']);
    assert.equal(keysOf(await words(anna, { sort: 'old' }))[0], 'words:A1:cat');
    assert.equal(keysOf(await words(anna, { sort: 'weak' }))[0], 'words:A1:cat');
    assert.equal(keysOf(await words(anna, { sort: 'az' }))[0], 'words:A1:cat');
    assert.deepEqual(keysOf(await words(anna, { q: 'Улучш' })), ['words:B1:improve']);
    assert.deepEqual(keysOf(await words(anna, { q: 'елка' })), ['custom:own-1']);
    assert.deepEqual(keysOf(await words(anna, { q: "100%_' OR 1=1 --" })), []);
    // The client finds «сдаваться» in the site data and sends the keys.
    assert.deepEqual(keysOf(await words(anna, { q: 'сдаваться', keys: ['phrasal:pv-give-up', 'phrasal:pv-other'] })), ['phrasal:pv-give-up']);
    const [improve] = (await words(anna, { q: 'improve' })).words;
    assert.deepEqual([improve.ipa, improve.ex, improve.level], ['ɪmˈpruːv', 'We improve it.', 'B2']);
    assert.deepEqual((await words(anna, { course: 'de' })).words.map((w) => [w.key, w.en]), [['de:Haus:noun', 'Haus']]);
    await call('POST', `admin/students/${anna.user.id}/words`, { payload: { sort: 'x; DROP TABLE kv' }, status: 400 });
    await call('POST', `admin/students/${anna.user.id}/words`, { payload: { days: 5 }, status: 400 });
  });

  test('values written by a broken client do not break the pages', async () => {
    const user = await register(app, { name: 'Сломанный' });
    await sync(user, {
      settings: 'text', daily: { streak: 'много', lastActiveDate: isoDay() }, theory: { grammar: { x: 5, y: { read: 'да', practice: [1] } }, speaking: 7, exams: { ct: { sets: [1], wrong: { a: 5 }, tests: { t: { best: [1, 0, 2, 3] } } } } },
      'p:words:A1:cat': { status: 'learning', card: { lapses: 'много' }, firstSeen: 'вчера' },
      'p:words:A2:trip': 'just a string',
      'p:custom:x': { status: 'known', en: { a: 1 }, card: { lapses: 1e300 }, firstSeen: '2026-99-99' },
    });
    const row = (await call('GET', `admin/students?q=${encodeURIComponent('сломанный')}`)).students[0];
    assert.deepEqual([row.known, row.learning, row.streak, row.fresh], [1, 1, 0, 0]);
    const o = await call('GET', `admin/students/${user.user.id}`);
    assert.equal(o.level, null);
    assert.deepEqual([o.grammar, o.exams], [[], []]);
    assert.equal((await words(user)).total, 2);
    assert.equal((await call('GET', `admin/students/${user.user.id}/pick`)).total, 1);
  });

  test('weak words: a deleted own word leaves the list, its answers stay in the log', async () => {
    const user = await register(app, { name: 'Глеб' });
    const now = Date.now();
    const own = { 'p:custom:0b1f-uuid': item({ en: 'by the way', ru: 'кстати' }) };
    await sync(user, { ...own, 'p:words:A1:cat': item() }, [
      { k: 'custom:0b1f-uuid', r: 1, t: now - 1000 }, { k: 'words:A1:cat', r: 1, t: now - 2000 }, { k: 'words:A2:trip', r: 1, t: now - 3000 },
    ]);
    const weak = async () => (await call('GET', `admin/students/${user.user.id}`)).weak.map((w) => [w.key, w.en, w.status]);
    assert.deepEqual(await weak(), [['custom:0b1f-uuid', 'by the way', 'learning'], ['words:A1:cat', 'cat', 'learning'], ['words:A2:trip', 'trip', 'new']]);
    await sync(user, { 'p:custom:0b1f-uuid': null });
    assert.deepEqual(await weak(), [['words:A1:cat', 'cat', 'learning'], ['words:A2:trip', 'trip', 'new']]);
  });

  test('words: a broad search may name thousands of keys', async () => {
    const keys = Array.from({ length: 9000 }, (_, i) => `colloc:c:some-longer-collocation-${i}`);
    assert.deepEqual(keysOf(await words(anna, { q: 'реше', keys: [...keys, 'colloc:c:make-a-decision'] })), ['colloc:c:make-a-decision']);
  });

  test('ten words for a lesson: weak and recent ones, without those used lately', async () => {
    const user = await register(app, { name: 'Вера' });
    const values = {};
    for (let i = 0; i < 12; i++) values[`p:words:A1:new${String(i).padStart(2, '0')}`] = item({ firstSeen: isoDay(i) });
    for (let i = 0; i < 12; i++) values[`p:words:A1:weak${String(i).padStart(2, '0')}`] = item({ firstSeen: isoDay(200), card: { lapses: 20 - i } });
    values['p:words:A1:known'] = item({ status: 'known', card: { lapses: 50 } });
    await sync(user, values);
    const url = `admin/students/${user.user.id}`;
    const first = await call('GET', `${url}/pick?tz=0`);
    assert.equal(first.total, 24);
    assert.equal(first.words.length, 10);
    assert.equal(first.words.filter((w) => w.recent).length, 5);
    assert.equal(first.words.filter((w) => w.weak).length, 5);
    assert.ok(keysOf(first).includes('words:A1:new00') && keysOf(first).includes('words:A1:weak00'));
    const second = await call('GET', `${url}/pick?tz=0&page=1`);
    assert.equal(keysOf(second).filter((k) => keysOf(first).includes(k)).length, 0);

    await call('POST', `${url}/lesson?tz=0`, { payload: { keys: keysOf(first), date: isoDay() } });
    await call('POST', `${url}/lesson?tz=0`, { payload: { keys: ['words:A1:new05'], date: isoDay(20) } }); // long ago: may come again
    const next = await call('GET', `${url}/pick?tz=0`);
    assert.equal(next.total, 14);
    assert.equal(keysOf(next).filter((k) => keysOf(first).includes(k)).length, 0);
    const marked = (await words(user, { q: 'new00' })).words;
    assert.equal(marked.length, 0); // no such headword in the dictionary table: found only by key
    const [word] = (await words(user, { keys: ['words:A1:new00'], q: 'new00' })).words;
    assert.deepEqual([word.usedOn, word.times], [isoDay(), 1]);

    assert.equal((await call('POST', `${url}/lesson?tz=0`, { payload: { keys: keysOf(first), date: isoDay() } })).changed, 0);
    assert.equal((await call('POST', `${url}/lesson?tz=0`, { payload: { keys: ['words:A1:new00'], date: isoDay(), used: false } })).changed, 1);
    await call('POST', `${url}/lesson?tz=0`, { payload: { keys: ['words:A1:new00'], date: isoDay(-5) }, status: 400 });
    await call('POST', `${url}/lesson?tz=0`, { payload: { keys: ['words:A1:new00'], date: '2026-02-30' }, status: 400 });
    await call('POST', `${url}/lesson?tz=0`, { payload: { keys: ['settings'], date: isoDay() }, status: 400 });
  });

  test('folders of the student', async () => {
    const folder = await call('POST', 'community/folders', {
      user: anna, payload: { name: 'Дом', course: 'en', published: false, items: ['words:A2:trip', 'phrasal:pv-give-up', 'words:A1:unknown'] },
    });
    const url = `admin/students/${anna.user.id}/folders`;
    const { folders } = await call('GET', url);
    assert.deepEqual([folders[0].name, folders[0].size, folders[0].published], ['Дом', 3, false]);
    const { words: list } = await call('GET', `${url}/${folder.id}`);
    assert.deepEqual(list.map((w) => [w.key, w.en, w.status]), [
      ['words:A2:trip', 'trip', 'known'], ['phrasal:pv-give-up', 'give up', 'learning'], ['words:A1:unknown', null, 'new'],
    ]);
    await call('GET', `admin/students/${boris.user.id}/folders/${folder.id}`, { status: 404 });
  });

  test('assigned words: the student answers only their own', async () => {
    const url = `admin/students/${anna.user.id}/assigned`;
    await call('GET', 'teacher-words', { user: null, status: 401 });
    assert.deepEqual(await call('GET', 'teacher-words', { user: anna }), { items: [] });
    await call('POST', url, {
      payload: {
        note: ' К пятнице ',
        words: [{ key: 'words:A1:cat', en: 'wrong spelling', ru: 'неверно' }, { key: 'phrasal:pv-look-up', en: 'look up', ru: 'искать' }, { en: 'cloud library', ru: 'облачная библиотека' }],
      },
    });
    await call('POST', url, { payload: { words: [{ en: 'cloud library' }] }, status: 400 });
    await call('POST', url, { payload: { words: [{ en: 'слово', ru: 'слово' }] }, status: 400 });
    await call('POST', url, { payload: { words: [{ key: 'settings', en: 'x', ru: 'x' }] }, status: 400 });
    const { items } = await call('GET', 'teacher-words', { user: anna });
    assert.equal(items.length, 3);
    const cat = items.find((i) => i.key === 'words:A1:cat');
    assert.deepEqual([cat.en, cat.ru, cat.note, cat.state], ['cat', 'кошка', 'К пятнице', 'new']);
    assert.deepEqual(Object.keys(cat).sort(), ['created_at', 'en', 'id', 'key', 'note', 'ru', 'state']);
    const own = items.find((i) => i.key.startsWith('custom:teacher-'));
    assert.equal(own.en, 'cloud library');

    assert.deepEqual(await call('GET', 'teacher-words', { user: boris }), { items: [] });
    await call('POST', `teacher-words/${cat.id}`, { user: boris, payload: { state: 'added' }, status: 404 });
    assert.deepEqual((await call('POST', 'teacher-words', { user: boris, payload: { ids: [cat.id], state: 'dismissed' } })).ids, []);
    await call('POST', `teacher-words/${cat.id}`, { user: anna, payload: { state: 'new' }, status: 400 });
    await call('POST', `teacher-words/${cat.id}`, { user: null, payload: { state: 'added' }, status: 401 });
    await call('POST', `teacher-words/${cat.id}`, { user: anna, payload: { state: 'added' } });
    await call('POST', 'teacher-words', { user: anna, payload: { ids: [own.id], state: 'dismissed' } });
    const states = Object.fromEntries((await call('GET', url)).items.map((i) => [i.en, i.state]));
    assert.deepEqual(states, { cat: 'added', 'look up': 'new', 'cloud library': 'dismissed' });
    assert.equal((await words(anna, { q: 'cat' })).words[0].assigned, 'added');

    // Assigning again asks the student again and keeps one row per word.
    await call('POST', url, { payload: { words: [{ en: 'Cloud  library', ru: 'облачная библиотека' }] } });
    const again = (await call('GET', 'teacher-words', { user: anna })).items;
    assert.equal(again.length, 3);
    assert.equal(again.find((i) => i.key === own.key).state, 'new');

    await call('DELETE', `${url}/${own.id}`);
    await call('DELETE', `${url}/${own.id}`, { status: 404 });
    await call('DELETE', `admin/students/${boris.user.id}/assigned/${cat.id}`, { status: 404 });
    await call('POST', `teacher-words/${own.id}`, { user: anna, payload: { state: 'added' }, status: 404 });
  });

  test('assignments and lesson marks follow an account merge and leave with the account', async () => {
    const { mergeAccounts } = await import('../src/auth/merge.js');
    const { withTransaction } = await import('../src/db.js');
    const from = await register(app, { name: 'Старый' });
    const into = await register(app, { name: 'Новый' });
    for (const u of [from, into]) {
      await call('POST', `admin/students/${u.user.id}/assigned`, { payload: { words: [{ key: 'words:A1:cat', en: 'cat', ru: 'кошка' }], note: u.user.name } });
    }
    await call('POST', `admin/students/${from.user.id}/assigned`, { payload: { words: [{ key: 'words:A2:trip', en: 'trip', ru: 'поездка' }] } });
    await call('POST', `admin/students/${from.user.id}/lesson`, { payload: { keys: ['words:A1:cat'], date: isoDay(1) } });
    await withTransaction(db.pool, (client) => mergeAccounts(client, from.user.id, into.user.id));
    const { items } = await call('GET', 'teacher-words', { user: into });
    assert.deepEqual(items.map((i) => [i.en, i.note]).sort(), [['cat', 'Новый'], ['trip', '']]);
    const marks = () => db.pool.query('SELECT word_key FROM lesson_words WHERE user_id = $1', [into.user.id]);
    assert.equal((await marks()).rowCount, 1);
    await call('GET', 'admin/students'); // fills student_stats
    await call('DELETE', 'me', { user: into, payload: { password: into.password } });
    assert.equal((await marks()).rowCount, 0);
    assert.equal((await db.pool.query('SELECT 1 FROM teacher_words WHERE user_id = $1', [into.user.id])).rowCount, 0);
  });

  test('stays fast with 20 000 words and 60 000 answers per student', async () => {
    const user = await register(app, { name: 'Большой словарь' });
    const id = user.user.id;
    await db.pool.query(
      `INSERT INTO words(id, en, ru, level, pos) SELECT 'B1:big' || n, 'big' || n, 'слово ' || n, 'B1', 'noun' FROM generate_series(1, 20000) n`,
    );
    await db.pool.query(
      `INSERT INTO kv(user_id, key, value, updated_at, size)
       SELECT $1, 'p:words:B1:big' || n, jsonb_build_object('c', 'words', 'id', 'B1:big' || n,
         'status', (ARRAY['learning', 'review', 'known'])[n % 3 + 1], 'firstSeen', (current_date - n % 300)::text, 'hard', n % 50 = 0,
         'fav', false, 'notes', jsonb_build_object('association', repeat('a', 60), 'memory', '', 'personalExample', '', 'source', ''),
         'lists', jsonb_build_object('collocations', '[]'::jsonb, 'synonyms', '[]'::jsonb, 'antonyms', '[]'::jsonb, 'family', '[]'::jsonb),
         'card', jsonb_build_object('due', now(), 'stability', 12.3456, 'difficulty', 5.4321, 'reps', 7, 'lapses', n % 7, 'state', 2, 'last_review', now())),
         1, 600 FROM generate_series(1, 20000) n`,
      [id],
    );
    await db.pool.query(
      `INSERT INTO reviews(user_id, k, r, t) SELECT $1, 'words:B1:big' || (n % 20000 + 1), n % 4 + 1,
         (extract(epoch FROM now()) * 1000)::bigint - n * 120000::bigint FROM generate_series(1, 60000) n`,
      [id],
    );
    await db.pool.query('ANALYZE kv; ANALYZE reviews; ANALYZE words');
    const times = {};
    const timed = async (name, fn) => {
      const t0 = performance.now();
      const res = await fn();
      times[name] = Math.round(performance.now() - t0);
      return res;
    };
    await timed('list, first count', () => call('GET', 'admin/students'));
    const list = await timed('list', () => call('GET', 'admin/students?sort=known'));
    assert.equal(list.students[0].known, 6667);
    await timed('overview', () => call('GET', `admin/students/${id}`));
    assert.equal((await timed('words', () => words(user))).total, 20000);
    await timed('words, search', () => words(user, { q: 'слово 777', sort: 'az' }));
    const keys = Array.from({ length: 9000 }, (_, i) => `colloc:c:some-longer-collocation-${i}`);
    await timed('words, 9000 keys', () => words(user, { q: 'слово 777', keys }));
    await timed('words, last page', () => words(user, { page: 499, sort: 'weak' }));
    await timed('pick', () => call('GET', `admin/students/${id}/pick`));
    console.log('ms:', JSON.stringify(times));
    for (const [name, ms] of Object.entries(times)) assert.ok(ms < 1500, `${name}: ${ms} ms`);
  });
});
