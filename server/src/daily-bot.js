// Daily Telegram message: the word of the day and a reminder to do the daily lesson (praise when it is done),
// once per local day for every learner who linked Telegram and did not switch it off.
//
// runDaily() is called by scripts/daily-bot.js (cron, every 15 minutes) and by a timer in src/index.js. The
// hosting stops an idle process, so the timer alone is not enough; both may run at once, in any number of
// processes: whoever inserts the learner's bot_daily row for the day sends the message.
import { apiCaller, botReply, sleep } from './bot.js';

export const DEFAULT_HOUR = 17;
export const DEFAULT_TZ = 'Europe/Minsk';
// A run that comes late (the host was down) still sends within this many hours after the chosen one.
const GRACE_HOURS = 3;
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const DAY_MS = 86_400_000;
const BATCH = 200;
const PAUSE_MS = 50; // at most 20 messages per second
const MAX_RETRY_AFTER = 60; // seconds; a longer flood wait is left to the next run
const MAX_OUTAGE = 5; // failures in a row that are not about the learner: stop, the next run tries again
const FLOOD = 3; // a 429 weighs more: one may be about one chat, a second in a row means the whole bot must wait
const KEEP_DAYS = 60;
const LESSON_REVIEWS = 10; // the same rule as the streak in routes/stats.js

const POS = {
  noun: 'существительное', verb: 'глагол', adj: 'прилагательное', adv: 'наречие', phrase: 'выражение', phrasal: 'фразовый глагол',
};

export const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** «1 слово», «3 слова», «5 слов». */
export function plural(n, one, few, many) {
  const d = n % 10;
  const h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
}

// ------------------------------------------------------------------ local time

/** True for an IANA time zone this Node knows. */
export function validTimeZone(tz) {
  if (typeof tz !== 'string' || tz.length > 64 || !/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** «UTC+3», the same as in the cabinet (web/src/views/account/DailyMessage.jsx). */
const zoneName = (tz, ms) =>
  new Intl.DateTimeFormat('ru', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(ms)
    .find((p) => p.type === 'timeZoneName').value.replace('GMT', 'UTC');

/** Milliseconds to add to UTC to get the wall clock of `tz` at the moment `ms`. */
function offsetAt(tz, ms) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(ms).map((p) => [p.type, Number(p.value)]),
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(ms / 1000) * 1000;
}

/** The learner's day at `ms`: {day: 'YYYY-MM-DD', hour, start, end} (start and end of the day in ms). */
export function localDay(tz, ms) {
  const zone = validTimeZone(tz) ? tz : DEFAULT_TZ;
  const wall = ms + offsetAt(zone, ms);
  const midnight = Math.floor(wall / DAY_MS) * DAY_MS; // as if it were UTC
  const instant = (wallMs) => wallMs - offsetAt(zone, wallMs - offsetAt(zone, wallMs)); // right on DST days too
  return {
    day: new Date(midnight).toISOString().slice(0, 10),
    hour: new Date(wall).getUTCHours(),
    start: instant(midnight),
    end: instant(midnight + DAY_MS),
  };
}

// ------------------------------------------------------------------ word of the day

// Nobody asked for this very word, and some learners are teenagers: sex, violence of that kind, suicide and
// swearing stay in the dictionary but are never sent as the word of the day. Checked in the word and its example.
const UNSUITABLE = '\\m(sex\\w*|rap(e|ed|es|ing|ists?)|naked|nud(e|es|ity)|porn\\w*|erotic\\w*|orgasm\\w*|penis\\w*|vagina\\w*' +
  '|condoms?|prostitut\\w*|masturbat\\w*|molest\\w*|incest\\w*|suicid\\w*|whores?|sluts?|bitch\\w*|bastards?|damn(ed)?|crap' +
  '|shit\\w*|fuck\\w*|ass(es|holes?)?)\\M';
const ANY = `level = $1 AND ru <> '' AND concat_ws(' ', en, ex) !~* '${UNSUITABLE}'`;
const COMPLETE = `${ANY} AND ipa <> '' AND ex <> '' AND details->>'exRu' <> ''
  AND pos IN ('noun', 'verb', 'adj', 'adv', 'phrase', 'phrasal') AND NOT COALESCE(details->'register' ? 'slang', false)`;
// The best pool that is big enough wins: words whose level comes from a word list, not from frequency; then
// any complete entry; then anything with a translation.
const POOLS = [`${COMPLETE} AND COALESCE(details->>'lsrc', '') <> 'freq'`, COMPLETE, ANY];
const MIN_POOL = 30;

/**
 * Returns pick(level, day): the word of that day, the same for everybody at the level. Words are taken in one
 * fixed shuffled order, a step per day, so none repeats before all of them were shown.
 */
export function wordPicker(db) {
  const cache = new Map();
  return async function pick(level, day) {
    const key = `${level}:${day}`;
    if (cache.has(key)) return cache.get(key);
    const word = await wordOfDay(db, level, day);
    if (!word) return null; // not kept: the dictionary may be loading right now
    if (cache.size >= 50) cache.clear();
    cache.set(key, word);
    return word;
  };
}

async function wordOfDay(db, level, day) {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
  for (const [i, where] of POOLS.entries()) {
    // The pool is read once: the checks look into every entry's details.
    const { rows: [found] } = await db.query(
      `WITH pool AS MATERIALIZED (SELECT id, count(*) OVER ()::int AS size FROM words WHERE ${where}),
            chosen AS (SELECT id, size FROM pool ORDER BY md5(id), id LIMIT 1 OFFSET (SELECT $2::int % max(size) FROM pool))
       SELECT c.size, w.id, w.en, w.ru, w.ipa, w.pos, w.level, w.ex, w.details->>'exRu' AS "exRu" FROM chosen c JOIN words w ON w.id = c.id`,
      [level, n],
    );
    if (!found || (found.size < MIN_POOL && i < POOLS.length - 1)) continue;
    const { size, ...word } = found;
    return word;
  }
  return null;
}

// ------------------------------------------------------------------ what the learner did today

const count = (v, max = 100_000) => (Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), max) : 0);
const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** Level, streak, due cards and today's work. kv values come from the client: nothing about them is certain. */
export async function learnerState(db, userId, today) {
  const { rows } = await db.query("SELECT key, value FROM kv WHERE user_id = $1 AND key IN ('settings', 'daily') AND NOT deleted", [userId]);
  const settings = object(rows.find((r) => r.key === 'settings')?.value);
  const daily = object(rows.find((r) => r.key === 'daily')?.value);
  const german = settings.course === 'de';
  const [startIso, endIso] = [new Date(today.start).toISOString(), new Date(today.end).toISOString()];
  const [{ rows: [{ reviews }] }, { rows: [cards] }] = await Promise.all([
    db.query('SELECT count(*)::int AS reviews FROM reviews WHERE user_id = $1 AND t >= $2 AND t < $3', [userId, today.start, today.end]),
    // Card dates are ISO strings in UTC, so they compare as text. German words have no review log.
    db.query(
      `SELECT count(*) FILTER (WHERE value->>'status' IN ('learning', 'review') AND value->'card'->>'due' COLLATE "C" < $3)::int AS due,
              count(*) FILTER (WHERE value->'card'->>'last_review' COLLATE "C" >= $4)::int AS answered
         FROM kv WHERE user_id = $1 AND key LIKE $2 AND NOT deleted`,
      [userId, german ? 'de:%' : 'p:%', endIso, startIso],
    ),
  ]);
  const { rows: [tutor] } = await db.query(
    `SELECT (SELECT count(*)::int FROM teacher_words WHERE user_id = $1 AND state = 'new') AS words,
            count(*)::int AS homework, min(due_on)::text AS due FROM homework WHERE user_id = $1 AND done_at IS NULL`,
    [userId],
  );
  const yesterday = new Date(Date.parse(`${today.day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
  const mine = daily.date === today.day;
  const counted = mine && !german ? count(daily.reviewsDone) : 0;
  const answered = german ? cards.answered : Math.max(reviews, counted);
  return {
    level: LEVELS.includes(settings.level) ? settings.level : 'A1',
    german,
    tutor: { ...tutor, late: Boolean(tutor.due && tutor.due < today.day) },
    minutes: lessonMinutes(settings, german, cards.due),
    due: cards.due,
    newDone: mine && !german ? count(daily.newDone) : 0,
    reviewed: mine && !german ? counted : answered, // the review log also holds the first answers to new words
    done: answered >= LESSON_REVIEWS || (mine && !german && daily.goalMet === true),
    streak: german ? 0 : [today.day, yesterday].includes(daily.lastActiveDate) ? count(daily.streak) : 0,
  };
}

// ------------------------------------------------------------------ texts

const words = (n) => plural(n, 'слово', 'слова', 'слов');
const button = (text, publicUrl) => ({ inline_keyboard: [[{ text, web_app: { url: publicUrl } }]] });

/** New words and reviews a day, with the rules of older profiles (web/src/lib/limits.js). */
function limitsOf(settings) {
  let fresh = settings.dailyNew == null ? 10 : count(settings.dailyNew, 500);
  const old = count(settings.dailyReviewMax, 1000);
  let reviews = old && old !== 150 ? old : null;
  const minutes = count(settings.dailyMinutes, 240);
  if (settings.dailyReviews != null) reviews = count(settings.dailyReviews, 1000);
  else if (minutes && minutes !== 15 && fresh) {
    const fits = Math.max(1, Math.round((minutes * 60 * 0.4) / 45));
    fresh = minutes < 15 ? Math.min(fresh, fits) : Math.max(fresh, Math.min(20, fits));
    reviews = Math.min(reviews ?? 1000, Math.max(10, Math.round((minutes * 60 * 0.6) / 10 / 10) * 10));
  }
  return { fresh, reviews: reviews ?? 50 };
}

/** About how long today's lesson takes: 45 s for a new word, 10 s for a review; 0: nothing to do. */
function lessonMinutes(settings, german, due) {
  if (german) return Math.max(3, Math.round((count(settings.deCount, 200) || Math.min(100, (count(settings.deMinutes, 240) || 5) * 2)) / 2));
  const { fresh, reviews } = limitsOf(settings);
  const seconds = fresh * 45 + Math.min(due, reviews) * 10;
  return seconds && Math.max(1, Math.round(seconds / 60));
}

/** The word of the day as Telegram HTML. */
export function wordText(word, { german = false } = {}) {
  if (!word) return '';
  const meta = [word.ipa && `/${escapeHtml(word.ipa)}/`, POS[word.pos], escapeHtml(word.level)].filter(Boolean).join(' · ');
  const lines = [`${german ? 'Английское слово дня' : 'Слово дня'}: <b>${escapeHtml(word.en)}</b>`, meta, escapeHtml(word.ru)];
  if (word.ex) lines.push('', `<i>${escapeHtml(word.ex)}</i>`);
  if (word.ex && word.exRu) lines.push(escapeHtml(word.exRu));
  return lines.join('\n');
}

/** What to say about today's lesson, and the button under it. */
export function lessonText(s) {
  const streak = s.streak > 1 ? plural(s.streak, 'день', 'дня', 'дней') : '';
  if (s.done) {
    const more = s.due ? ` Если хочется ещё, к повторению осталось ${words(s.due)}.` : '';
    return { text: `Занятие на сегодня сделано, отличная работа.${streak ? ` Серия: ${streak}.` : ''}${more}`, action: 'Открыть Wordroom' };
  }
  const keep = streak ? ` Серия: ${streak}, сегодняшнее занятие её продлит.` : '';
  const doneSoFar = [
    s.newDone && plural(s.newDone, 'новое слово', 'новых слова', 'новых слов'),
    s.reviewed && plural(s.reviewed, 'повторение', 'повторения', 'повторений'),
  ].filter(Boolean).join(', ');
  if (doneSoFar) return { text: `Занятие уже начато: ${doneSoFar}. Осталось закончить.${keep}`, action: 'Продолжить занятие' };
  const time = s.minutes ? ` Это около ${plural(s.minutes, 'минуты', 'минут', 'минут')}.` : '';
  const due = s.due ? ` К повторению ${words(s.due)}.` : '';
  return { text: `Занятие дня ещё впереди.${due}${time}${keep}`, action: 'Начать занятие' };
}

/** What the tutor has set and the learner has not done yet; empty when there is nothing. */
export function tutorText({ words: assigned = 0, homework = 0, due = null, late = false } = {}) {
  const date = due ? new Date(`${due}T00:00:00Z`).toLocaleDateString('ru', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';
  const when = !date ? '' : late ? `, срок ${date} уже прошёл` : `, ближайшее до ${date}`;
  const parts = [
    homework && `Домашнее задание: ${plural(homework, 'пункт', 'пункта', 'пунктов')}${when}.`,
    assigned && `Новые слова от преподавателя: ${assigned}.`,
  ].filter(Boolean);
  return parts.length ? `${parts.join(' ')} Всё это на странице «Сегодня».` : '';
}

/** The whole daily message (sendMessage parameters without chat_id). */
export function dailyMessage(word, state, publicUrl) {
  const lesson = lessonText(state);
  return {
    parse_mode: 'HTML',
    text: [wordText(word, state), tutorText(state.tutor), lesson.text, 'Не присылать: /stop'].filter(Boolean).join('\n\n'),
    link_preview_options: { is_disabled: true },
    reply_markup: button(lesson.action, publicUrl),
  };
}

// ------------------------------------------------------------------ the run

/** The daily message needs what the bot needs: a token and an https address for the Mini App button. */
export const dailyEnabled = (config) =>
  Boolean(config.telegramBotToken && config.telegramBot && config.publicUrl?.startsWith('https://'));

// The learner may switch the message off, or block the bot, while the run is going: claim() checks again.
const WANTS = `u.telegram_id IS NOT NULL AND COALESCE(p.daily, true) AND p.blocked_tg IS DISTINCT FROM u.telegram_id`;

async function dueUsers(db, now, afterId) {
  const { rows: zones } = await db.query('SELECT DISTINCT tz FROM bot_prefs');
  const days = [...new Set([DEFAULT_TZ, ...zones.map((z) => z.tz)])].map((tz) => ({ tz, ...localDay(tz, now) }));
  const { rows } = await db.query(
    `SELECT u.id, u.telegram_id, z.tz
       FROM users u
       LEFT JOIN bot_prefs p ON p.user_id = u.id
       JOIN unnest($1::text[], $2::date[], $3::int[]) AS z(tz, day, hour) ON z.tz = COALESCE(p.tz, $4)
      WHERE u.id > $5 AND ${WANTS}
        AND z.hour >= COALESCE(p.hour, $6::int) AND z.hour < COALESCE(p.hour, $6::int) + ${GRACE_HOURS}
        AND (COALESCE(p.days, 127) >> (extract(isodow FROM z.day)::int - 1)) & 1 = 1
        AND NOT EXISTS (SELECT 1 FROM bot_daily d WHERE d.user_id = u.id AND d.day = z.day)
      ORDER BY u.id LIMIT ${BATCH}`,
    [days.map((d) => d.tz), days.map((d) => d.day), days.map((d) => d.hour), DEFAULT_TZ, afterId, DEFAULT_HOUR],
  );
  const byZone = new Map(days.map((d) => [d.tz, d]));
  return rows.map((r) => ({ id: r.id, telegramId: r.telegram_id, today: byZone.get(r.tz) }));
}

/** Takes the learner's day; false when another process has it or the learner no longer wants the message. */
async function claim(db, user) {
  const { rowCount } = await db.query(
    `INSERT INTO bot_daily (user_id, day)
     SELECT u.id, $2 FROM users u LEFT JOIN bot_prefs p ON p.user_id = u.id
      WHERE u.id = $1 AND u.telegram_id = $3 AND ${WANTS}
     ON CONFLICT DO NOTHING`,
    [user.id, user.today.day, user.telegramId],
  );
  return rowCount === 1;
}

const settle = (db, user, state) => db.query('UPDATE bot_daily SET state = $3 WHERE user_id = $1 AND day = $2', [user.id, user.today.day, state]);
/** Nothing was delivered: the next run may try again. */
const release = (db, user) => db.query("DELETE FROM bot_daily WHERE user_id = $1 AND day = $2 AND state = 'sending'", [user.id, user.today.day]);

const isBlocked = (err) =>
  err.code === 403 || (err.code === 400 && /chat not found|user is deactivated|PEER_ID_INVALID/i.test(err.message));
// The request never reached Telegram: no address, or no connection. After any other network error (no answer in
// time, a reset) the message may have been delivered, so the day stays taken: better one message missed than one
// sent twice. ETIMEDOUT can mean both; when several addresses were tried, `errors` holds one error for each.
const NO_CONNECTION = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];
const neverSent = ({ cause }) =>
  NO_CONNECTION.includes(cause?.code) || (cause?.errors ?? [cause]).every((e) => e?.syscall === 'connect');

/**
 * Sends today's message to everybody whose hour has come. Safe to call at any time and from any process.
 * @param {{db: import('pg').Pool, config: object, fetchImpl?: typeof fetch, log?: object, now?: number,
 *          signal?: AbortSignal, wait?: (ms: number, signal: AbortSignal) => Promise<void>}} options
 * @returns {Promise<{sent: number, blocked: number, failed: number}>}
 */
export async function runDaily({ db, config, fetchImpl = fetch, log = console, now = Date.now(), signal = new AbortController().signal, wait = sleep }) {
  const result = { sent: 0, blocked: 0, failed: 0 };
  if (!dailyEnabled(config)) return result;
  // `signal` stops the run between two learners; a message on its way is not cut off.
  const call = apiCaller(config.telegramBotToken, fetchImpl, new AbortController().signal, 15_000);
  const pick = wordPicker(db);
  let outage = 0;

  async function send(message) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await call('sendMessage', message);
      } catch (err) {
        const retryAfter = Number(err.retryAfter) || 1;
        if (err.code !== 429 || attempt === 3 || retryAfter > MAX_RETRY_AFTER || signal.aborted) throw err;
        await wait(retryAfter * 1000, signal);
        if (signal.aborted) throw err;
      }
    }
  }

  /** Returns false when the run should stop: the problem is not this learner's. */
  async function serve(user) {
    if (!(await claim(db, user))) return true;
    let message;
    try {
      const state = await learnerState(db, user.id, user.today);
      message = { chat_id: user.telegramId, ...dailyMessage(await pick(state.level, user.today.day), state, config.publicUrl) };
    } catch (err) {
      await release(db, user);
      throw err;
    }
    const error = await send(message).then(() => null, (err) => err);
    if (!error) {
      result.sent++;
      outage = 0;
      await settle(db, user, 'sent');
      return true;
    }
    if (isBlocked(error)) {
      result.blocked++;
      outage = 0;
      await db.query(
        'INSERT INTO bot_prefs (user_id, blocked_tg) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET blocked_tg = EXCLUDED.blocked_tg',
        [user.id, user.telegramId],
      );
      await settle(db, user, 'blocked');
      return true;
    }
    result.failed++;
    log.warn({ err: { message: error.message }, user: user.id }, 'daily message not sent');
    const badToken = error.code === 401 || error.code === 404;
    if (badToken || error.code === 429 || error.code >= 500 || neverSent(error)) await release(db, user);
    else await settle(db, user, 'failed');
    // Any other 4xx is about this message; a flood limit, a 5xx or no answer is about Telegram.
    if (error.code === 429) outage += FLOOD;
    else outage = error.code >= 400 && error.code < 500 ? 0 : outage + 1;
    return !badToken && outage < MAX_OUTAGE;
  }

  let last = 0;
  for (;;) {
    const users = await dueUsers(db, now, last);
    for (const user of users) {
      if (signal.aborted) return result;
      last = user.id;
      const started = Date.now();
      try {
        if (!(await serve(user))) return result;
      } catch (err) {
        result.failed++;
        log.warn({ err: { message: err.message }, user: user.id }, 'daily message failed');
      }
      await wait(Math.max(0, PAUSE_MS - (Date.now() - started)), signal);
    }
    if (users.length < BATCH) break;
  }
  if (result.sent) await db.query('DELETE FROM bot_daily WHERE day < current_date - $1::int', [KEEP_DAYS]);
  return result;
}

/**
 * Runs runDaily() soon after the start and then every `everyMs` while the process lives (runs never overlap).
 * @returns {{stop: () => Promise<void>}}
 */
export function startDailyTimer({ firstMs = 20_000, everyMs = 5 * 60_000, log, ...options }) {
  const controller = new AbortController();
  let running = Promise.resolve();
  let timer;
  const plan = (ms) => {
    timer = setTimeout(() => {
      running = runDaily({ ...options, log, signal: controller.signal })
        .then((r) => (r.sent || r.blocked || r.failed) && log.info(r, 'daily messages'))
        .catch((err) => log.warn({ err: { message: err.message } }, 'daily messages: run failed'))
        .finally(() => controller.signal.aborted || plan(everyMs));
    }, ms);
    timer.unref();
  };
  plan(firstMs);
  return {
    async stop() {
      controller.abort();
      clearTimeout(timer);
      await running;
    },
  };
}

// ------------------------------------------------------------------ bot commands

const setDaily = (db, telegramId, on) =>
  db.query(
    `INSERT INTO bot_prefs AS p (user_id, daily, monthly) SELECT id, $2, $2 FROM users WHERE telegram_id = $1
     ON CONFLICT (user_id) DO UPDATE SET daily = EXCLUDED.daily, monthly = EXCLUDED.monthly, blocked_tg = CASE WHEN EXCLUDED.daily THEN NULL ELSE p.blocked_tg END
     RETURNING hour, tz`,
    [telegramId, on],
  );

/** /start with a sign-in code proves that the chat is open again, but changes no choice. */
export const unblockChat = (db, telegramId) => db.query('UPDATE bot_prefs SET blocked_tg = NULL WHERE blocked_tg = $1', [telegramId]);

/**
 * Returns reply(update) for /start, /stop and /word in a private chat: sendMessage parameters, or null when
 * the update is something else (bot.js botReply answers the rest).
 */
export function dailyCommands({ db, publicUrl, now = Date.now }) {
  const pick = wordPicker(db);
  return async function reply(update) {
    const msg = update?.message;
    if (typeof msg?.text !== 'string' || msg.chat?.type !== 'private' || !Number.isSafeInteger(msg.from?.id)) return null;
    const command = msg.text.trim().split(/\s+/)[0].split('@')[0].toLowerCase();
    const from = msg.from.id;
    const answer = (text, extra = {}) => ({ chat_id: msg.chat.id, text, ...extra });

    if (command === '/start') {
      const { rows: [prefs] } = await setDaily(db, from, true);
      const welcome = botReply(update, publicUrl);
      const zone = !prefs || prefs.tz === DEFAULT_TZ || !validTimeZone(prefs.tz) ? 'по Минску' : `(часовой пояс ${zoneName(prefs.tz, now())})`;
      const note = prefs
        ? `Каждый день в ${prefs.hour}:00 ${zone} сюда приходят слово дня и напоминание о занятии. Слово прямо сейчас: /word. Не присылать: /stop.`
        : 'Слово дня: /word. Чтобы оно приходило каждый день, войди в Wordroom через Telegram.';
      return { ...welcome, text: `${welcome.text}\n\n${note}` };
    }
    if (command === '/stop') {
      const { rowCount } = await setDaily(db, from, false);
      return answer(rowCount
        ? 'Слово дня, напоминания и итоги месяца больше не придут. Включить снова: /start. Слово по запросу: /word.'
        : 'Ежедневные сообщения и так не подключены. Слово дня по запросу: /word.');
    }
    if (command === '/word') {
      const { rows: [user] } = await db.query(
        `SELECT p.tz, k.value->>'level' AS level, k.value->>'course' AS course FROM users u
           LEFT JOIN bot_prefs p ON p.user_id = u.id
           LEFT JOIN kv k ON k.user_id = u.id AND k.key = 'settings' AND NOT k.deleted
          WHERE u.telegram_id = $1`,
        [from],
      );
      const level = LEVELS.includes(user?.level) ? user.level : 'A1';
      const word = await pick(level, localDay(user?.tz ?? DEFAULT_TZ, now()).day);
      if (!word) return answer('Слово дня пока не готово. Попробуй позже.');
      return answer(wordText(word, { german: user?.course === 'de' }), {
        parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: button('Открыть Wordroom', publicUrl),
      });
    }
    return null;
  };
}
