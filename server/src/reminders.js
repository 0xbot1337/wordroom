// Reminders besides the daily Telegram message: a letter with the word of the day, and a second Telegram message in
// the evening when the lesson is still not done. Both only for those who switched them on (bot_prefs.mail, .again).
// Whoever inserts the row of `reminders` sends; a failure is not repeated, a missed reminder is no harm.
import { apiCaller, sleep } from './bot.js';
import { DEFAULT_HOUR, DEFAULT_TZ, dailyEnabled, learnerState, lessonText, localDay, wordPicker, wordText } from './daily-bot.js';

export const AGAIN_AFTER = 3; // hours after the first message
const LATEST = 22;
const GRACE = 3;
const MAX_FAILURES = 5;

export const daysOf = (bits) => [1, 2, 3, 4, 5, 6, 7].filter((d) => (bits >> (d - 1)) & 1);
export const bitsOf = (days) => days.reduce((n, d) => n | (1 << (d - 1)), 0);

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** @returns {Promise<{sent: number, failed: number}>} */
export async function runReminders({ db, config, mailer = null, fetchImpl = fetch, log = console, now = Date.now(), signal = new AbortController().signal, wait = sleep }) {
  const result = { sent: 0, failed: 0 };
  const telegram = dailyEnabled(config);
  const mail = Boolean(mailer && config.smtpUrl && config.publicUrl);
  if (!telegram && !mail) return result;
  const { rows } = await db.query(
    `SELECT u.id, u.telegram_id, u.email, p.tz, COALESCE(p.hour, $1::int) AS hour, p.days, p.mail AND u.email_verified_at IS NOT NULL AS mail,
        p.again AND p.daily AND u.telegram_id IS NOT NULL AND p.blocked_tg IS DISTINCT FROM u.telegram_id AS again
       FROM bot_prefs p JOIN users u ON u.id = p.user_id WHERE p.mail OR p.again ORDER BY u.id`, [DEFAULT_HOUR]);
  const call = telegram && apiCaller(config.telegramBotToken, fetchImpl, signal, 15_000);
  const pick = wordPicker(db);
  let failures = 0;
  for (const user of rows) {
    const today = localDay(user.tz ?? DEFAULT_TZ, now);
    const weekday = new Date(`${today.day}T12:00:00Z`).getUTCDay() || 7;
    if (!daysOf(user.days).includes(weekday)) continue;
    const second = user.hour + AGAIN_AFTER;
    const kinds = [
      mail && user.mail && today.hour >= user.hour && today.hour < user.hour + GRACE && 'mail',
      telegram && user.again && second <= LATEST && today.hour >= second && today.hour <= Math.min(LATEST, second + 1) && 'again',
    ].filter(Boolean);
    for (const kind of kinds) {
      if (signal.aborted || failures >= MAX_FAILURES) return result;
      try {
        const state = await learnerState(db, user.id, today);
        if (kind === 'again' && state.done) continue; // not claimed: nothing to say, and the lesson stays done
        const { rowCount } = await db.query('INSERT INTO reminders (user_id, day, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [user.id, today.day, kind]);
        if (!rowCount) continue;
        const lesson = lessonText(state);
        if (kind === 'again') {
          await call('sendMessage', {
            chat_id: user.telegram_id, text: `${lesson.text}\n\nНапоминания настраиваются в профиле. Не присылать: /stop`,
            reply_markup: { inline_keyboard: [[{ text: lesson.action, web_app: { url: config.publicUrl } }]] },
          });
        } else {
          const word = await pick(state.level, today.day);
          await mailer.send({
            kind: 'reminder', to: user.email, subject: state.done ? 'Слово дня — Wordroom' : 'Занятие дня ждёт — Wordroom',
            text: [plain(wordText(word, state)), '', plain(lesson.text), '', `${lesson.action}: ${config.publicUrl}/`, '', `Частоту писем можно изменить или отключить их здесь: ${config.publicUrl}/#/account?tab=settings`, '', '— Wordroom'].join('\n'),
          });
        }
        result.sent++;
        failures = 0;
      } catch (err) {
        result.failed++;
        failures++;
        log.warn({ err: { message: err.message }, user: user.id }, 'reminder not sent');
      }
      await wait(60, signal);
    }
  }
  if (result.sent) await db.query("DELETE FROM reminders WHERE day < $1::date - 60", [new Date(now).toISOString().slice(0, 10)]);
  return result;
}
