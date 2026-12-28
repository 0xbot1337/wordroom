// Results of the month, sent on the 1st in the learner's evening hour (until the 3rd when the host was down): to
// Telegram when it is linked, otherwise to the confirmed address. Whoever inserts the monthly_reports row sends it.
import { apiCaller, sleep } from './bot.js';
import { DEFAULT_HOUR, DEFAULT_TZ, dailyEnabled, escapeHtml, localDay, plural, validTimeZone } from './daily-bot.js';

const LAST_DAY = 3;
const NAMES = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS = ['', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const MODES = { card: 'карточки', choice: 'выбор ответа', quiz: 'выбор ответа', type: 'ввод слова', spelling: 'ввод слова', listen: 'на слух', sentence: 'предложения', cloze: 'предложения' };

/** 'YYYY-MM-01' of the month `back` months before the day. */
export function monthBefore(day, back = 1) {
  const [y, m] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10);
}

/** Everything known about the month; days and hours are the learner's own. */
export async function monthStats(db, userId, month, tz) {
  const where = `user_id = $1 AND t >= extract(epoch FROM ($2::date)::timestamp AT TIME ZONE $3) * 1000
    AND t < extract(epoch FROM ($2::date + interval '1 month') AT TIME ZONE $3) * 1000`;
  const args = [userId, month, tz];
  const local = `(to_timestamp(t / 1000.0) AT TIME ZONE $3)`;
  const [{ rows: [sum] }, { rows: days }, { rows: hours }, { rows: weekdays }, { rows: modes }, { rows: hard }, { rows: devices }, { rows: [german] }] = await Promise.all([
    db.query(`SELECT count(*)::int AS n, count(DISTINCT k)::int AS words, count(DISTINCT ${local}::date)::int AS days,
        COALESCE(sum(LEAST(GREATEST(COALESCE(ms, 0), 0), 120000)), 0)::bigint AS ms,
        count(*) FILTER (WHERE COALESCE(mode, 'card') <> 'card')::int AS answers,
        count(*) FILTER (WHERE COALESCE(mode, 'card') <> 'card' AND r > 1)::int AS correct FROM reviews WHERE ${where}`, args),
    db.query(`SELECT ${local}::date::text AS day, count(*)::int AS n FROM reviews WHERE ${where} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 1`, args),
    db.query(`SELECT extract(hour FROM ${local})::int AS hour, count(*)::int AS n FROM reviews WHERE ${where} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 1`, args),
    db.query(`SELECT extract(isodow FROM ${local})::int AS weekday, count(*)::int AS n FROM reviews WHERE ${where} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 1`, args),
    db.query(`SELECT COALESCE(mode, 'card') AS mode, count(*)::int AS n FROM reviews WHERE ${where} GROUP BY 1 ORDER BY 2 DESC LIMIT 3`, args),
    db.query(`SELECT w.en, count(*)::int AS n FROM reviews r JOIN words w ON r.k = 'words:' || w.id WHERE r.r = 1 AND ${where} GROUP BY w.en HAVING count(*) > 1 ORDER BY 2 DESC, 1 LIMIT 5`, args),
    db.query(`SELECT device, count(DISTINCT (started_at AT TIME ZONE $3)::date)::int AS n FROM visits WHERE user_id = $1 AND device <> ''
        AND (started_at AT TIME ZONE $3) >= $2::date AND (started_at AT TIME ZONE $3) < $2::date + interval '1 month' GROUP BY 1 ORDER BY 2 DESC`, args),
    db.query(`SELECT count(*)::int AS n FROM kv WHERE user_id = $1 AND key LIKE 'de:%' AND NOT deleted
        AND value->'card'->>'last_review' COLLATE "C" >= to_char(($2::date)::timestamp AT TIME ZONE $3 AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS')
        AND value->'card'->>'last_review' COLLATE "C" < to_char(($2::date + interval '1 month') AT TIME ZONE $3 AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS')`, args),
  ]);
  const { rows: [fresh] } = await db.query(
    `SELECT count(*)::int AS n FROM (SELECT DISTINCT k FROM reviews WHERE ${where}) m
      WHERE NOT EXISTS (SELECT 1 FROM reviews o WHERE o.user_id = $1 AND o.k = m.k AND o.t < extract(epoch FROM ($2::date)::timestamp AT TIME ZONE $3) * 1000)`, args);
  return { ...sum, ms: Number(sum.ms), fresh: fresh.n, best: days[0] ?? null, hour: hours[0]?.hour ?? null, weekday: weekdays[0]?.weekday ?? null, modes, hard, devices, german: german.n };
}

const time = (ms) => { const m = Math.round(ms / 60_000); return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`; };

/** { subject, text } of the letter, plain text; `before`: the month before that. */
export function monthlyText(month, s, before) {
  const [y, m] = month.split('-').map(Number);
  const size = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const diff = s.n - (before?.n ?? 0);
  const change = !before?.n ? '' : diff ? ` (на ${Math.abs(diff)} ${diff > 0 ? 'больше' : 'меньше'}, чем за ${NAMES[(m + 10) % 12]})` : ` (столько же, сколько за ${NAMES[(m + 10) % 12]})`;
  const lines = [
    s.n && `Повторений: ${s.n}${change}`,
    s.fresh && `Новых слов: ${s.fresh}, всего разных слов: ${s.words}`,
    s.n && `Дней с занятиями: ${s.days} из ${size}`,
    s.ms >= 60_000 && `Время занятий: ${time(s.ms)}`,
    s.answers && `Верных ответов: ${Math.round((s.correct / s.answers) * 100)}% из ${s.answers}`,
    s.german && `Немецкий: ${plural(s.german, 'слово', 'слова', 'слов')} в работе`,
    s.best && `Самый активный день: ${Number(s.best.day.slice(8))} ${OF[m - 1]}, ${plural(s.best.n, 'повторение', 'повторения', 'повторений')}`,
    s.weekday && `Чаще всего: ${WEEKDAYS[s.weekday]}, около ${s.hour}:00`,
    s.modes.length > 1 && `Больше всего заданий: ${[...new Set(s.modes.map((x) => MODES[x.mode] ?? x.mode))].join(', ')}`,
    s.devices.length && `Устройства: ${s.devices.map((d) => `${d.device.toLowerCase()} (${plural(d.n, 'день', 'дня', 'дней')})`).join(', ')}`,
    s.hard.length && `Стоит повторить: ${s.hard.map((x) => x.en).join(', ')}`,
  ].filter(Boolean);
  return { subject: `Итоги месяца: ${NAMES[m - 1]} ${y}`, text: lines.join('\n') };
}

/** @returns {Promise<{sent: number, failed: number}>} */
export async function runMonthly({ db, config, mailer = null, fetchImpl = fetch, log = console, now = Date.now(), signal = new AbortController().signal, wait = sleep }) {
  const result = { sent: 0, failed: 0 };
  const telegram = dailyEnabled(config);
  const mail = Boolean(mailer && config.smtpUrl && config.publicUrl);
  // Nowhere on Earth is it the 1st–3rd: nothing to look for.
  if ((!telegram && !mail) || ![-14, 0, 14].some((h) => new Date(now + h * 3_600_000).getUTCDate() <= LAST_DAY)) return result;
  const call = telegram && apiCaller(config.telegramBotToken, fetchImpl, signal, 15_000);
  const { rows: users } = await db.query(
    `SELECT u.id, u.telegram_id, u.email, u.email_verified_at, p.hour, p.blocked_tg,
        COALESCE(p.tz, (SELECT v.tz FROM visits v WHERE v.user_id = u.id AND v.tz <> '' ORDER BY v.id DESC LIMIT 1), $1) AS tz
       FROM users u LEFT JOIN bot_prefs p ON p.user_id = u.id
      WHERE COALESCE(p.monthly, true) AND (u.telegram_id IS NOT NULL OR u.email_verified_at IS NOT NULL) ORDER BY u.id`, [DEFAULT_TZ]);
  for (const user of users) {
    if (signal.aborted) break;
    const tz = validTimeZone(user.tz) ? user.tz : DEFAULT_TZ;
    const { day, hour } = localDay(tz, now);
    const date = Number(day.slice(8));
    if (date > LAST_DAY || hour < (user.hour ?? DEFAULT_HOUR)) continue;
    const toChat = telegram && user.telegram_id && user.blocked_tg !== user.telegram_id;
    if (!toChat && !(mail && user.email_verified_at && user.email)) continue;
    const month = monthBefore(day);
    const { rowCount } = await db.query('INSERT INTO monthly_reports (user_id, month) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user.id, month]);
    if (!rowCount) continue;
    const settle = (state) => db.query('UPDATE monthly_reports SET state = $3 WHERE user_id = $1 AND month = $2', [user.id, month, state]);
    const release = () => db.query('DELETE FROM monthly_reports WHERE user_id = $1 AND month = $2', [user.id, month]);
    let sending = false;
    try {
      const stats = await monthStats(db, user.id, month, tz);
      if (!stats.n && !stats.german) { await settle('empty'); continue; }
      const { subject, text } = monthlyText(month, stats, await monthStats(db, user.id, monthBefore(month), tz));
      const link = `${config.publicUrl}/#/stats`;
      sending = true;
      if (toChat) {
        await call('sendMessage', {
          chat_id: user.telegram_id, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
          text: `<b>${escapeHtml(subject)}</b>\n\n${escapeHtml(text)}\n\nНе присылать: /stop`,
          reply_markup: { inline_keyboard: [[{ text: 'Вся статистика', web_app: { url: config.publicUrl } }]] },
        });
      } else {
        await mailer.send({ kind: 'monthly', to: user.email, subject: `${subject} — Wordroom`,
          text: ['Привет.', '', `${subject}.`, '', text, '', `Вся статистика: ${link}`, '', 'Отключить это письмо можно в профиле: «Итоги месяца».', '', '— Wordroom'].join('\n') });
      }
      await settle('sent');
      result.sent++;
    } catch (err) {
      result.failed++;
      log.warn({ err: { message: err.message }, user: user.id }, 'monthly results not sent');
      // Not delivered for sure: the next run tries again. Otherwise one message missed is better than two.
      if (!sending || err.code === 429 || err.code === 401 || err.code >= 500) await release(); else await settle('failed');
      if (sending && (err.code === 429 || err.code === 401 || err.code >= 500)) break;
    }
    await wait(60, signal);
  }
  return result;
}
