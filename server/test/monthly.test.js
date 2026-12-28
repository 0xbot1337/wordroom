import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { monthBefore, monthStats, monthlyText, runMonthly } from '../src/monthly.js';
import { cleanupVisits, parseAgent } from '../src/routes/visits.js';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';

test('names the device, the system and the browser', () => {
  const of = (ua) => Object.values(parseAgent(ua)).join(' · ');
  assert.equal(of('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1'), 'Телефон · iOS · Safari');
  assert.equal(of('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 YaBrowser/24.1 Safari/537.36'), 'Компьютер · Windows · Яндекс Браузер');
  assert.equal(of('Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 Chrome/130.0 Safari/537.36'), 'Планшет · Android · Chrome');
  assert.equal(of(''), ' ·  · ');
  assert.equal(monthBefore('2027-01-01'), '2026-12-01');
});

const db = await setupTestDb();
describe('visits and results of the month', { skip: db.skip }, () => {
  let app, ann, bob;
  before(async () => {
    app = await makeApp(db, { env: { TELEGRAM_BOT_TOKEN: '42:SECRET', TELEGRAM_BOT_MODE: 'webhook', PUBLIC_URL: 'https://wordroom.example' } });
    ann = await register(app);
    bob = await register(app);
    await app.pg.query('UPDATE users SET telegram_id = 501 WHERE id = $1', [ann.user.id]);
  });
  after(async () => { await app?.close(); await db.teardown(); });
  const call = (method, url, token, payload) => app.inject({ method, url, payload, headers: { ...(token ? bearer(token) : {}), 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537' } });

  test('a visit is kept once per half an hour and only its learner sees it', async () => {
    assert.equal((await call('POST', '/api/visits', null, {})).statusCode, 401);
    for (let i = 0; i < 2; i++) assert.equal((await call('POST', '/api/visits', ann.token, { app: 'pwa', screen: '1920x1080', lang: 'ru-RU', tz: 'Europe/Minsk' })).statusCode, 200);
    const mine = (await call('GET', '/api/visits', ann.token)).json();
    assert.equal(mine.visits.length, 1);
    const [v] = mine.visits;
    assert.deepEqual([v.hits, v.device, v.os, v.browser, v.app, v.screen, v.tz, Boolean(v.ip)], [2, 'Компьютер', 'Windows', 'Chrome', 'pwa', '1920x1080', 'Europe/Minsk', true]);
    assert.equal((await call('GET', '/api/visits', bob.token)).json().total, 0);
    await app.pg.query("UPDATE visits SET last_at = now() - interval '91 days', started_at = '2026-12-05T10:00:00Z'");
    await cleanupVisits(app.pg);
    assert.equal((await call('GET', '/api/visits', ann.token)).json().visits[0].ip, null);
  });

  test('on the 1st the results of the month go out once', async () => {
    const at = (iso) => Date.parse(iso);
    const add = (k, r, t, mode = 'type') => app.pg.query('INSERT INTO reviews (user_id, k, r, t, mode, ms) VALUES ($1,$2,$3,$4,$5,30000)', [ann.user.id, k, r, at(t), mode]);
    await add('words:A1:cat', 3, '2026-11-20T10:00:00Z');
    await add('words:A1:cat', 1, '2026-12-02T16:10:00Z');
    await add('words:A1:dog', 3, '2026-12-02T16:20:00Z');
    await add('words:A1:dog', 3, '2026-12-09T16:20:00Z', 'card');
    await add('words:A1:sun', 3, '2026-12-31T21:30:00Z'); // already January in Minsk
    const s = await monthStats(app.pg, ann.user.id, '2026-12-01', 'Europe/Minsk');
    assert.deepEqual([s.n, s.words, s.fresh, s.days, s.ms, s.answers, s.correct, s.hour, s.weekday, s.best], [3, 2, 1, 2, 90000, 2, 1, 19, 3, { day: '2026-12-02', n: 2 }]);
    const { subject, text } = monthlyText('2026-12-01', s, { n: 1 });
    assert.equal(subject, 'Итоги месяца: декабрь 2026');
    assert.match(text, /Повторений: 3 \(на 2 больше, чем за ноябрь\)/);
    assert.match(text, /среда, около 19:00/);

    const sent = [];
    const fetchImpl = async (url, o) => { sent.push(JSON.parse(o.body)); return new Response(JSON.stringify({ ok: true, result: {} })); };
    const run = (iso) => runMonthly({ db: app.pg, config: app.config, fetchImpl, now: at(iso), wait: async () => {}, log: { warn: () => {} } });
    assert.deepEqual(await run('2026-12-31T15:00:00Z'), { sent: 0, failed: 0 });
    assert.deepEqual(await run('2027-01-01T08:00:00Z'), { sent: 0, failed: 0 }); // 11:00, before the learner's hour
    assert.deepEqual(await run('2027-01-01T15:00:00Z'), { sent: 1, failed: 0 });
    assert.deepEqual(await run('2027-01-01T16:00:00Z'), { sent: 0, failed: 0 });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chat_id, 501);
    assert.match(sent[0].text, /Устройства: компьютер \(1 день\)/);
  });

  test('can be switched off', async () => {
    assert.deepEqual((await call('GET', '/api/profile', ann.token)).json().monthly, { on: true, by: 'telegram' });
    assert.equal((await call('PATCH', '/api/profile', ann.token, { monthly: false })).json().monthly.on, false);
    assert.equal((await runMonthly({ db: app.pg, config: app.config, fetchImpl: () => assert.fail(), now: Date.parse('2027-02-01T18:00:00Z') })).sent, 0);
  });
});
