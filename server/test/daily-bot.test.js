// The daily Telegram message: whom, when and what; duplicates, blocked chats, flood limits; /start, /stop, /word.
// Telegram is always a fake fetch.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { webhookSecret } from '../src/bot.js';
import { loadConfig } from '../src/config.js';
import {
  dailyEnabled, dailyMessage, lessonText, localDay, plural, runDaily, startDailyTimer, validTimeZone, wordPicker, wordText,
} from '../src/daily-bot.js';
import { bearer, makeApp, setupTestDb } from './helpers.js';

const TOKEN = '42:SECRET-BOT-TOKEN';
const ENV = { NODE_ENV: 'test', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_MODE: 'webhook', PUBLIC_URL: 'https://wordroom.example' };
const config = loadConfig(ENV);
const minsk = (day, time) => Date.parse(`${day}T${time}:00+03:00`);
const NOW = minsk('2026-12-24', '17:05');

describe('daily message: time and texts', () => {
  test('localDay follows the time zone, also on the days the clocks change', () => {
    assert.deepEqual(localDay('Europe/Minsk', NOW), {
      day: '2026-12-24', hour: 17, start: minsk('2026-12-24', '00:00'), end: minsk('2026-12-25', '00:00'),
    });
    assert.equal(localDay('Europe/Minsk', minsk('2026-12-24', '00:00')).hour, 0);
    assert.equal(localDay('America/New_York', Date.parse('2026-12-24T03:00:00Z')).day, '2026-12-23');
    const spring = localDay('Europe/Warsaw', Date.parse('2026-03-29T12:00:00Z'));
    assert.equal(spring.day, '2026-03-29');
    assert.equal(spring.end - spring.start, 23 * 3_600_000);
    assert.equal(new Date(spring.start).toISOString(), '2026-03-28T23:00:00.000Z');
    assert.equal(localDay('No/Such', NOW).hour, 17, 'an unknown zone means Minsk');
  });

  test('validTimeZone', () => {
    for (const tz of ['Europe/Minsk', 'UTC', 'Etc/GMT+3', 'America/Argentina/Buenos_Aires']) assert.equal(validTimeZone(tz), true, tz);
    for (const tz of ['', 'Mars/Base', '+03:00', null, 5, 'x'.repeat(80)]) assert.equal(validTimeZone(tz), false, String(tz));
  });

  test('Russian plurals', () => {
    const w = (n) => plural(n, 'слово', 'слова', 'слов');
    assert.deepEqual([1, 2, 5, 11, 12, 21, 22, 25, 111, 112].map(w), [
      '1 слово', '2 слова', '5 слов', '11 слов', '12 слов', '21 слово', '22 слова', '25 слов', '111 слов', '112 слов',
    ]);
  });

  test('the reminder depends on what was done today', () => {
    const base = { due: 0, newDone: 0, reviewed: 0, answered: 0, streak: 0, minutes: 15, done: false };
    assert.equal(lessonText(base).text, 'Занятие дня ещё впереди. Это около 15 минут.');
    assert.equal(lessonText({ ...base, due: 3, streak: 4 }).text,
      'Занятие дня ещё впереди. К повторению 3 слова. Это около 15 минут. Серия: 4 дня, сегодняшнее занятие её продлит.');
    const started = lessonText({ ...base, newDone: 2, reviewed: 5 });
    assert.equal(started.text, 'Занятие уже начато: 2 новых слова, 5 повторений. Осталось закончить.');
    assert.equal(started.action, 'Продолжить занятие');
    const done = lessonText({ ...base, done: true, streak: 5, due: 1 });
    assert.equal(done.text, 'Занятие на сегодня сделано, отличная работа. Серия: 5 дней. Если хочется ещё, к повторению осталось 1 слово.');
    assert.equal(done.action, 'Открыть Wordroom');
  });

  test('dictionary text is escaped', () => {
    const word = { en: 'R&B <b>', ru: 'a<b', ipa: 'x<y', pos: 'noun', level: 'B1', ex: '1 < 2 & 3 > 2', exRu: '<i>' };
    assert.equal(wordText(word), 'Слово дня: <b>R&amp;B &lt;b&gt;</b>\n/x&lt;y/ · существительное · B1\na&lt;b\n\n<i>1 &lt; 2 &amp; 3 &gt; 2</i>\n&lt;i&gt;');
    const message = dailyMessage(null, { done: true, due: 0, streak: 0 }, 'https://wordroom.example');
    assert.equal(message.text, 'Занятие на сегодня сделано, отличная работа.\n\nНе присылать: /stop', 'without words there is still a reminder');
    assert.deepEqual(message.reply_markup.inline_keyboard, [[{ text: 'Открыть Wordroom', web_app: { url: 'https://wordroom.example' } }]]);
  });

  test('runs only with a token, the bot switched on and an https address', () => {
    assert.equal(dailyEnabled(config), true);
    assert.equal(dailyEnabled(loadConfig({ ...ENV, TELEGRAM_BOT_TOKEN: '' })), false);
    assert.equal(dailyEnabled(loadConfig({ ...ENV, TELEGRAM_BOT: 'false' })), false);
    assert.equal(dailyEnabled(loadConfig({ ...ENV, PUBLIC_URL: 'http://localhost' })), false);
  });
});

const db = await setupTestDb();

describe('daily message: database', { skip: db.skip }, () => {
  before(async () => {
    const row = (level, i, over = {}) => ({
      id: `${level}:word${i}`, en: `word${i}`, level, pos: 'noun', ru: `слово${i}`, ipa: 'wɜːd', ex: `Example ${i} < ${i + 1}.`,
      details: { exRu: `Пример ${i}.`, lsrc: 'wordroom' }, ...over,
    });
    const rows = [
      ...Array.from({ length: 40 }, (_, i) => row('A1', i)),
      row('A1', 900, { details: { exRu: 'Пример.', register: ['slang'] } }),
      row('A1', 901, { ipa: '' }),
      row('A1', 902, { details: { exRu: 'Пример.', lsrc: 'freq' } }),
      row('A1', 903, { en: 'Naked' }),
      row('A1', 904, { ex: 'Suicide is not the answer.' }),
      ...Array.from({ length: 35 }, (_, i) => row('B2', i)),
      row('C2', 1, { ipa: null, ex: null, details: null }),
      row('C2', 2, { ru: '' }),
    ];
    await db.pool.query(
      `INSERT INTO words (id, en, level, pos, ru, ipa, ex, details)
       SELECT id, en, level, pos, ru, ipa, ex, details FROM jsonb_to_recordset($1::jsonb)
         AS r(id text, en text, level text, pos text, ru text, ipa text, ex text, details jsonb)`,
      [JSON.stringify(rows)],
    );
  });
  beforeEach(async () => {
    await db.pool.query('DELETE FROM users');
  });
  after(async () => {
    await db.teardown();
  });

  // ---------------------------------------------------------------- helpers
  let nextTg = 1000;
  async function learner({ tg = ++nextTg, prefs = null, kv = {}, reviews = [] } = {}) {
    const { rows: [{ id }] } = await db.pool.query('INSERT INTO users (telegram_id, name) VALUES ($1, $2) RETURNING id', [tg, 'Ученик']);
    if (prefs) {
      const p = { daily: true, hour: 17, tz: 'Europe/Minsk', blocked_tg: null, ...prefs };
      await db.pool.query('INSERT INTO bot_prefs (user_id, daily, hour, tz, blocked_tg) VALUES ($1, $2, $3, $4, $5)', [id, p.daily, p.hour, p.tz, p.blocked_tg]);
    }
    for (const [key, value] of Object.entries(kv)) {
      await db.pool.query('INSERT INTO kv (user_id, key, value, updated_at) VALUES ($1, $2, $3, 1)', [id, key, JSON.stringify(value)]);
    }
    for (const [i, t] of reviews.entries()) {
      await db.pool.query('INSERT INTO reviews (user_id, k, r, t) VALUES ($1, $2, 3, $3)', [id, `words:A1:word${i}`, t]);
    }
    return { id, tg };
  }

  /** Fake Telegram; `answer(body, n)` may return an error body, a thrown error or nothing (success). */
  function telegram(answer = () => null) {
    const sent = [];
    const tries = [];
    const fetchImpl = async (url, init) => {
      assert.equal(url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
      const body = JSON.parse(init.body);
      tries.push(body);
      const problem = answer(body, tries.length);
      if (problem instanceof Error) throw problem;
      if (problem) return new Response(JSON.stringify({ ok: false, ...problem }), { status: problem.error_code });
      sent.push(body);
      return new Response(JSON.stringify({ ok: true, result: {} }));
    };
    return { sent, tries, fetchImpl, chats: () => sent.map((m) => m.chat_id) };
  }
  const quiet = { info() {}, warn() {} };
  const waits = [];
  const run = (tg, over = {}) =>
    runDaily({ db: db.pool, config, fetchImpl: tg.fetchImpl, log: quiet, now: NOW, wait: async (ms) => { waits.push(ms); }, ...over });
  const states = async () => (await db.pool.query('SELECT user_id, state FROM bot_daily ORDER BY user_id')).rows.map((r) => r.state);

  // ---------------------------------------------------------------- word of the day
  test('the word: another one every day, the same for everybody, complete and not slang', async () => {
    const days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10));
    const pick = wordPicker(db.pool);
    const month = [];
    for (const d of days) month.push(await pick('A1', d));
    assert.equal(new Set(month.map((w) => w.id)).size, 40, 'no repeats before the pool ends');
    assert.ok(month.every((w) => !/90\d$/.test(w.id)), 'slang, incomplete, frequency-only and unsuitable entries are left out');
    assert.deepEqual(month[0], { ...month[0], pos: 'noun', level: 'A1', ipa: 'wɜːd' });
    assert.match(month[0].exRu, /^Пример \d+\.$/);
    assert.deepEqual(await wordPicker(db.pool)('A1', days[7]), month[7], 'another process picks the same');
    assert.notDeepEqual(month.map((w) => w.id), [...month].sort((a, b) => a.id.localeCompare(b.id)).map((w) => w.id), 'not alphabetical');
    assert.equal((await pick('C2', days[0])).id, 'C2:word1', 'a poor level still has a word');
    assert.equal(await pick('C1', days[0]), null);
    await db.pool.query("INSERT INTO words (id, en, level, pos, ru) VALUES ('C1:late', 'late', 'C1', 'adj', 'поздний')");
    assert.equal((await pick('C1', days[0])).id, 'C1:late', 'a dictionary loaded later is noticed on the same day');
    await db.pool.query("DELETE FROM words WHERE id = 'C1:late'");
  });

  // ---------------------------------------------------------------- whom and when
  test('sends once a day at the chosen local hour, and not hours later', async () => {
    const a = await learner();
    const early = telegram();
    await run(early, { now: minsk('2026-12-24', '16:59') });
    await run(early, { now: minsk('2026-12-24', '20:00') });
    assert.equal(early.tries.length, 0);

    const tg = telegram();
    assert.deepEqual(await run(tg), { sent: 1, blocked: 0, failed: 0 });
    await run(tg, { now: minsk('2026-12-24', '17:20') });
    await run(tg, { now: minsk('2026-12-24', '19:59') });
    assert.deepEqual(tg.chats(), [a.tg]);
    await run(tg, { now: minsk('2026-12-25', '17:00') });
    assert.deepEqual(tg.chats(), [a.tg, a.tg]);
    assert.notEqual(tg.sent[0].text, tg.sent[1].text, 'the next day has another word');
    assert.equal(tg.sent[0].parse_mode, 'HTML');
    assert.match(tg.sent[0].text, /^Слово дня: <b>word\d+<\/b>\n\/wɜːd\/ · существительное · A1\nслово\d+\n\n<i>Example \d+ &lt; \d+\.<\/i>\nПример \d+\.\n\nЗанятие дня ещё впереди\./);
    assert.deepEqual(tg.sent[0].reply_markup.inline_keyboard, [[{ text: 'Начать занятие', web_app: { url: 'https://wordroom.example' } }]]);
  });

  test('skips people without Telegram, with the message off or with a blocked chat; respects hour and zone', async () => {
    await db.pool.query("INSERT INTO users (email) VALUES ('no-telegram@example.com')");
    await learner({ prefs: { daily: false } });
    await learner({ tg: 77, prefs: { blocked_tg: 77 } });
    await learner({ prefs: { hour: 18 } });
    await learner({ prefs: { hour: 17, tz: 'Europe/Warsaw' } }); // 15:05 there
    const relinked = await learner({ prefs: { blocked_tg: 78 } }); // the refusal came from another chat
    const warsaw = await learner({ prefs: { hour: 15, tz: 'Europe/Warsaw' } });
    const broken = await learner({ prefs: { tz: 'Old/Zone' } }); // unknown to this Node: Minsk time
    const tg = telegram();
    await run(tg);
    assert.deepEqual(tg.chats(), [relinked.tg, warsaw.tg, broken.tg]);
  });

  test('several processes at once send one message each to everybody', async () => {
    const people = [];
    for (let i = 0; i < 12; i++) people.push((await learner()).tg);
    const tg = telegram();
    const results = await Promise.all([run(tg), run(tg), run(tg), run(tg)]);
    assert.deepEqual(tg.chats().sort(), people.sort());
    assert.equal(results.reduce((n, r) => n + r.sent, 0), 12);
    assert.deepEqual(new Set(await states()), new Set(['sent']));
  });

  test('is paced: no more than 20 messages per second', async () => {
    for (let i = 0; i < 3; i++) await learner();
    const tg = telegram();
    const at = [];
    await run(tg, { wait: undefined, fetchImpl: (...args) => (at.push(performance.now()), tg.fetchImpl(...args)) });
    assert.equal(tg.sent.length, 3);
    assert.ok(at[2] - at[0] >= 90, `three messages took ${at[2] - at[0]} ms`);
  });

  // ---------------------------------------------------------------- what
  test('text follows the level, the due cards and what was done today', async () => {
    const card = (due, last = null) => ({ status: 'review', card: { due, last_review: last } });
    const due = {
      'p:words:A1:a': card('2026-12-20T10:00:00.000Z'),
      'p:words:A1:b': card('2026-12-24T20:59:00.000Z'), // 23:59 in Minsk
      'p:words:A1:c': card('2026-12-24T21:00:00.000Z'), // tomorrow
      'p:words:A1:d': { ...card('2026-12-20T10:00:00.000Z'), status: 'known' },
      'p:words:A1:e': { status: 'learning', card: null },
      'p:words:A1:f': 'junk',
    };
    const today = { date: '2026-12-24', newDone: 0, reviewsDone: 0, goalMet: false, streak: 3, lastActiveDate: '2026-12-23' };
    const cases = [
      [{ kv: { settings: { level: 'B2', dailyNew: 30, dailyReviews: 1 }, daily: today, ...due } }, /· B2\n[\s\S]*впереди\. К повторению 2 слова\. Это около 23 минут\. Серия: 3 дня/],
      [{ kv: { daily: { ...today, newDone: 4, reviewsDone: 1 } } }, /уже начато: 4 новых слова, 1 повторение\./],
      [{ kv: { daily: { ...today, goalMet: true, streak: 4, lastActiveDate: '2026-12-24' } } }, /сделано, отличная работа\. Серия: 4 дня\./],
      [{ kv: { daily: { ...today, date: '2026-12-23', goalMet: true } } }, /ещё впереди\..*Серия: 3 дня/], // yesterday's object
      [{ kv: { daily: { ...today, date: '2026-12-20', lastActiveDate: '2026-12-20' } } }, /ещё впереди\. Это около 8 минут\.\n/], // a broken streak is not mentioned
      [{ reviews: Array.from({ length: 10 }, (_, i) => minsk('2026-12-24', '08:00') + i) }, /сделано, отличная работа/], // another device, counters not synced yet
      [{ reviews: Array.from({ length: 10 }, (_, i) => minsk('2026-12-23', '23:00') + i) }, /ещё впереди/],
      [{ kv: { settings: { course: 'de', level: 'B2' }, 'de:x': card('2026-12-30T00:00:00.000Z', '2026-12-24T07:00:00.000Z') } }, /^Английское слово дня[\s\S]*уже начато: 1 повторение/],
      [{ kv: { settings: { level: 'B1', dailyMinutes: 5, dailyNew: 10, dailyReviewMax: 150 } } }, /Это около 2 минут\./], // an old profile, web/src/lib/limits.js
      [{ kv: { settings: { course: 'de', deMinutes: 30 } } }, /Это около 30 минут\./],
      [{ kv: { settings: { dailyNew: 0 } } }, /ещё впереди\.\n/], // nothing due, no new words: no length
      [{ kv: { settings: 'junk', daily: [1], 'p:words:A1:z': { status: 'review', card: { due: { a: 1 } } } } }, /· A1\n[\s\S]*ещё впереди/],
      [{ kv: { settings: { level: '<b>', dailyNew: 1, dailyReviews: -5 }, daily: { ...today, streak: 'many', newDone: '<i>' } } }, /· A1\n[\s\S]*Это около 1 минуты\.\n/],
    ];
    for (const [data] of cases) await learner(data);
    const tg = telegram();
    assert.deepEqual(await run(tg), { sent: cases.length, blocked: 0, failed: 0 });
    for (const [i, [, expected]] of cases.entries()) assert.match(tg.sent[i].text, expected, `case ${i}`);
  });

  // ---------------------------------------------------------------- failures
  test('a blocked chat is left alone until /start', async () => {
    const a = await learner();
    const b = await learner({ prefs: { hour: 16 } });
    const tg = telegram((m) => (m.chat_id === a.tg ? { error_code: 403, description: 'Forbidden: bot was blocked by the user' } : null));
    assert.deepEqual(await run(tg), { sent: 1, blocked: 1, failed: 0 });
    assert.deepEqual(tg.chats(), [b.tg], 'the others get theirs');
    await run(tg, { now: minsk('2026-12-25', '17:05') });
    assert.equal(tg.tries.filter((m) => m.chat_id === a.tg).length, 1, 'not tried again');
    const { rows: [prefs] } = await db.pool.query('SELECT blocked_tg, daily FROM bot_prefs WHERE user_id = $1', [a.id]);
    assert.deepEqual(prefs, { blocked_tg: a.tg, daily: true });
  });

  test('429: waits as long as Telegram asks and sends again', async () => {
    const a = await learner();
    waits.length = 0;
    const tg = telegram((_, n) => (n === 1 ? { error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 7 } } : null));
    assert.deepEqual(await run(tg), { sent: 1, blocked: 0, failed: 0 });
    assert.deepEqual(tg.chats(), [a.tg]);
    assert.ok(waits.includes(7000));
  });

  test('a long flood wait and a server error are left to the next run', async () => {
    for (const problem of [
      { error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 900 } },
      { error_code: 502, description: 'Bad Gateway' },
    ]) {
      await db.pool.query('DELETE FROM users');
      await learner();
      const down = telegram(() => problem);
      assert.deepEqual(await run(down), { sent: 0, blocked: 0, failed: 1 });
      assert.equal(down.tries.length, 1);
      const tg = telegram();
      assert.equal((await run(tg, { now: NOW + 15 * 60_000 })).sent, 1);
    }
  });

  test('a flood limit for the whole bot stops the run, a limit of one chat does not', async () => {
    const people = [];
    for (let i = 0; i < 6; i++) people.push((await learner()).tg);
    const flood = { error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 900 } };
    const one = telegram((m) => (m.chat_id === people[0] ? flood : null));
    assert.deepEqual(await run(one), { sent: 5, blocked: 0, failed: 1 });

    await db.pool.query('DELETE FROM bot_daily');
    const all = telegram(() => flood);
    await run(all);
    assert.equal(all.tries.length, 2, 'Telegram asked to wait: no more requests');
    assert.deepEqual(await states(), []);
  });

  test('an unclear failure is not repeated: the message may have arrived', async () => {
    await learner();
    const lost = telegram(() => new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    assert.equal((await run(lost)).failed, 1);
    const tg = telegram();
    await run(tg);
    assert.equal(tg.tries.length, 0);
    assert.deepEqual(await states(), ['failed']);

    // But a request that never left is. The causes are what fetch() gives when the host cannot be reached.
    const refused = (code, address) => Object.assign(new Error(`connect ${code}`), { code, syscall: 'connect', address });
    for (const cause of [
      { code: 'ENOTFOUND', syscall: 'getaddrinfo' },
      { code: 'UND_ERR_CONNECT_TIMEOUT' },
      { code: 'EHOSTUNREACH', syscall: 'connect' },
      { code: 'ETIMEDOUT', syscall: 'connect' },
      Object.assign(new AggregateError([refused('ETIMEDOUT', '1.1.1.1'), refused('ENETUNREACH', '::1')]), { code: 'ETIMEDOUT' }),
    ]) {
      await db.pool.query('DELETE FROM bot_daily');
      const offline = telegram(() => Object.assign(new TypeError('fetch failed'), { cause }));
      assert.equal((await run(offline)).failed, 1);
      assert.deepEqual(await states(), [], `${cause.code}: the day is free again`);
    }
    assert.equal((await run(tg)).sent, 1);

    await db.pool.query('DELETE FROM bot_daily');
    const reset = telegram(() => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ETIMEDOUT', syscall: 'read' } }));
    await run(reset);
    assert.deepEqual(await states(), ['failed'], 'lost while waiting for the answer');
  });

  test('one failing learner does not stop the others; an outage or a wrong token stops the run', async () => {
    const people = [];
    for (let i = 0; i < 8; i++) people.push((await learner()).tg);
    const lines = [];
    const log = { info() {}, warn: (data, text) => lines.push({ data, text }) };
    let tg = telegram((m) => (m.chat_id === people[2] ? { error_code: 400, description: "Bad Request: can't parse entities" } : m.chat_id === people[4] ? new TypeError('boom') : null));
    assert.deepEqual(await run(tg, { log }), { sent: 6, blocked: 0, failed: 2 });
    assert.equal(lines.length, 2);
    assert.ok(!JSON.stringify(lines).includes('SECRET'), 'the token is never logged');

    await db.pool.query('DELETE FROM bot_daily');
    tg = telegram(() => ({ error_code: 500, description: 'Internal' }));
    await run(tg);
    assert.equal(tg.tries.length, 5);
    tg = telegram(() => ({ error_code: 401, description: 'Unauthorized' }));
    await run(tg);
    assert.equal(tg.tries.length, 1);
    assert.deepEqual(await states(), [], 'nobody loses the day');
  });

  test('stops between two learners when the process shuts down; old days are cleaned up', async () => {
    const a = await learner();
    await learner();
    await db.pool.query("INSERT INTO bot_daily (user_id, day) VALUES ($1, current_date - 90), ($1, current_date - 5)", [a.id]);
    const controller = new AbortController();
    const tg = telegram(() => (controller.abort(), null));
    assert.equal((await run(tg, { signal: controller.signal })).sent, 1);
    assert.deepEqual(tg.chats(), [a.tg]);
    await run(telegram());
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM bot_daily WHERE day < current_date - 60')).rows[0].n, 0);
  });

  test('the timer runs soon after the start and stops cleanly', async () => {
    // The real clock: the learner's hour is the current one.
    const { hour } = localDay('Europe/Minsk', Date.now());
    const a = await learner({ prefs: { hour } });
    const tg = telegram();
    const timer = startDailyTimer({ db: db.pool, config, log: quiet, fetchImpl: tg.fetchImpl, firstMs: 1, everyMs: 5 });
    for (let i = 0; i < 200 && !tg.sent.length; i++) await new Promise((r) => setTimeout(r, 10));
    await timer.stop();
    const tries = tg.tries.length;
    await new Promise((r) => setTimeout(r, 40));
    assert.deepEqual(tg.chats(), [a.tg]);
    assert.equal(tg.tries.length, tries);
  });

  // ---------------------------------------------------------------- commands
  describe('bot commands', () => {
    let app;
    before(async () => {
      app = await makeApp(db, { env: ENV, fetchImpl: async () => { throw new Error('no request expected'); } });
    });
    after(() => app?.close());

    async function say(text, tg, chat = { id: tg, type: 'private' }) {
      const res = await app.inject({
        method: 'POST', url: '/api/telegram/webhook', headers: { 'x-telegram-bot-api-secret-token': webhookSecret(TOKEN) },
        payload: { update_id: 1, message: { message_id: 1, from: { id: tg, first_name: 'А' }, chat, text } },
      });
      assert.equal(res.statusCode, 200, res.body);
      return res.json();
    }
    const prefs = async (id) => (await db.pool.query('SELECT daily, hour, blocked_tg FROM bot_prefs WHERE user_id = $1', [id])).rows[0];

    test('/stop and /start switch the message; /start opens a blocked chat again', async () => {
      const a = await learner({ prefs: { hour: 9, blocked_tg: 1 } });
      const other = await learner();
      let answer = await say('/stop', a.tg);
      assert.equal(answer.method, 'sendMessage');
      assert.match(answer.text, /больше не придут/);
      assert.equal((await prefs(a.id)).daily, false);
      assert.equal(await prefs(other.id), undefined, 'nobody else is touched');
      const tg = telegram();
      await run(tg, { now: minsk('2026-12-24', '09:10') });
      assert.equal(tg.sent.length, 0);

      await db.pool.query('UPDATE bot_prefs SET blocked_tg = $2 WHERE user_id = $1', [a.id, a.tg]);
      answer = await say('/start@WordroomBot', a.tg);
      assert.match(answer.text, /^Привет\. Wordroom[\s\S]*Каждый день в 9:00 по Минску/);
      assert.deepEqual(answer.reply_markup.inline_keyboard, [[{ text: 'Открыть Wordroom', web_app: { url: 'https://wordroom.example' } }]]);
      assert.deepEqual(await prefs(a.id), { daily: true, hour: 9, blocked_tg: null });
      await run(tg, { now: minsk('2026-12-24', '09:10') });
      assert.deepEqual(tg.chats(), [a.tg]);

      const abroad = await learner({ prefs: { hour: 8, tz: 'Europe/Warsaw' } });
      assert.match((await say('/start', abroad.tg)).text, /Каждый день в 8:00 \(часовой пояс UTC\+[12]\)/);
      const odd = await learner({ prefs: { tz: 'Old/Zone' } });
      assert.match((await say('/start', odd.tg)).text, /Каждый день в 17:00 по Минску/, 'the zone the message really uses');
    });

    test('a sign-in link opens the chat but does not undo /stop', async () => {
      const a = await learner({ prefs: { daily: false } });
      await db.pool.query('UPDATE bot_prefs SET blocked_tg = $2 WHERE user_id = $1', [a.id, a.tg]);
      await say(`/start login_${'a'.repeat(43)}`, a.tg);
      assert.deepEqual(await prefs(a.id), { daily: false, hour: 17, blocked_tg: null });
    });

    test('/word answers at once with the word of the level and does not use up the day', async () => {
      const a = await learner({ kv: { settings: { level: 'B2' } } });
      const answer = await say('/word', a.tg);
      assert.equal(answer.parse_mode, 'HTML');
      assert.match(answer.text, /^Слово дня: <b>word\d+<\/b>\n\/wɜːd\/ · существительное · B2\n/);
      assert.equal(answer.text, (await say('/word', a.tg)).text);
      assert.deepEqual(await states(), []);
      assert.match((await say('/word', 424242)).text, /· A1\n/, 'works without an account');
      const german = await learner({ kv: { settings: { level: 'B2', course: 'de' } } });
      assert.match((await say('/word', german.tg)).text, /^Английское слово дня: /);
    });

    test('strangers and groups change nothing', async () => {
      assert.match((await say('/stop', 424242)).text, /и так не подключены/);
      assert.match((await say('/start', 424242)).text, /войди в Wordroom через Telegram/);
      const a = await learner();
      assert.deepEqual(await say('/stop', a.tg, { id: -100, type: 'group' }), { ok: true });
      assert.equal(await prefs(a.id), undefined);
      assert.deepEqual(await say('привет', a.tg), { ok: true });
    });

    test('the cabinet and the bot share the settings', async () => {
      const a = await learner();
      await say('/stop', a.tg);
      const { createSession } = await import('../src/auth/session.js');
      const token = await createSession(db.pool, app.config, a.id, 'test');
      const res = await app.inject({ method: 'GET', url: '/api/profile', headers: bearer(token) });
      assert.equal(res.json().daily.on, false);
    });
  });
});
