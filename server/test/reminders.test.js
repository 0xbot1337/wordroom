import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { runDaily } from '../src/daily-bot.js';
import { bitsOf, daysOf, runReminders } from '../src/reminders.js';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';

test('days of the week as bits', () => {
  assert.equal(bitsOf([1, 3, 5]), 21);
  assert.deepEqual(daysOf(21), [1, 3, 5]);
  assert.deepEqual(daysOf(0), []);
});

const db = await setupTestDb();
describe('reminders', { skip: db.skip }, () => {
  let app, ann;
  const sent = [], letters = [];
  const fetchImpl = async (url, o) => { sent.push(JSON.parse(o.body)); return new Response(JSON.stringify({ ok: true, result: {} })); };
  const patch = async (payload) => (await app.inject({ method: 'PATCH', url: '/api/profile', payload, headers: bearer(ann.token) })).json();
  // 2 March 2026 is a Monday; Minsk is UTC+3.
  const run = (iso, job = runReminders) => job({ db: app.pg, config: { ...app.config, smtpUrl: 'smtp://x' }, mailer: { send: async (m) => letters.push(m) }, fetchImpl, now: Date.parse(iso), wait: async () => {}, log: { warn: (e) => assert.fail(JSON.stringify(e)) } });
  before(async () => {
    app = await makeApp(db, { env: { TELEGRAM_BOT_TOKEN: '42:SECRET', TELEGRAM_BOT_MODE: 'webhook', PUBLIC_URL: 'https://wordroom.example' } });
    ann = await register(app);
    await app.pg.query('UPDATE users SET telegram_id = 77, email_verified_at = now() WHERE id = $1', [ann.user.id]);
    await app.pg.query("INSERT INTO words (id, level, en, ru, ex, ipa, pos) VALUES ('A1:cat', 'A1', 'cat', 'кот', 'The cat sleeps.', '/kæt/', 'noun') ON CONFLICT DO NOTHING");
  });
  after(async () => { await app?.close(); await db.teardown(); });

  test('nothing beyond the daily message until it is switched on', async () => {
    assert.deepEqual((await run('2026-03-02T14:30:00Z')).sent, 0);
    assert.deepEqual((await patch({ remind: { days: [1, 2, 3, 4, 5] } })).remind.days, [1, 2, 3, 4, 5]);
  });
  test('the daily message keeps silent on days off', async () => {
    assert.equal((await run('2026-03-07T14:30:00Z', runDaily)).sent, 0); // Saturday
    assert.equal((await run('2026-03-09T14:30:00Z', runDaily)).sent, 1); // Monday
  });
  test('a letter and a second reminder once a day', async () => {
    const saved = await patch({ remind: { again: true, mail: true } });
    assert.deepEqual([saved.remind.again, saved.remind.mail, saved.remind.days.length], [true, true, 5]);
    sent.length = 0;
    assert.equal((await run('2026-03-10T14:30:00Z')).sent, 1); // 17:30: the letter
    assert.equal((await run('2026-03-10T14:40:00Z')).sent, 0);
    assert.equal(letters.length, 1);
    assert.doesNotMatch(letters[0].text, /<b>|&amp;/);
    assert.match(letters[0].text, /account\?tab=settings/);
    assert.equal((await run('2026-03-10T17:10:00Z')).sent, 1); // 20:10
    assert.equal((await run('2026-03-10T17:20:00Z')).sent, 0);
    assert.equal(sent[0].chat_id, 77);
    assert.equal((await run('2026-03-14T17:10:00Z')).sent, 0); // Saturday
  });
});
