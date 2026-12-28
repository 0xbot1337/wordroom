#!/usr/bin/env node
// Sends the daily Telegram message to everybody whose hour has come (src/daily-bot.js). Meant for cron, every
// 15 minutes; safe to run at any time and next to a running server. Prints something only when it did something.
// Usage: node --env-file=.env scripts/daily-bot.js   (reads DATABASE_URL, TELEGRAM_BOT_TOKEN, PUBLIC_URL)
import { loadConfig } from '../src/config.js';
import { dailyEnabled, runDaily } from '../src/daily-bot.js';
import { createPool } from '../src/db.js';
import { createMailer } from '../src/mailer.js';
import { runMonthly } from '../src/monthly.js';
import { runReminders } from '../src/reminders.js';

const say = (text) => console.log(`${new Date().toISOString()} ${text}`);
const log = { info: () => {}, warn: (data, message) => say(`${message}: ${data.err?.message ?? ''}${data.user ? ` (user ${data.user})` : ''}`) };

let pool;
try {
  const config = loadConfig();
  if (dailyEnabled(config) || config.smtpUrl) {
    pool = createPool(config, { max: 2, statementTimeoutMs: 30_000 });
    const run = { db: pool, config, mailer: createMailer({ config, log }), log };
    const month = await runMonthly(run);
    const more = await runReminders(run);
    if (more.sent || more.failed) say(`Напоминания: отправлено ${more.sent}, ошибок ${more.failed}.`);
    if (month.sent || month.failed) say(`Итоги месяца: отправлено ${month.sent}, ошибок ${month.failed}.`);
  }
  if (!dailyEnabled(config)) {
    if (process.stdout.isTTY) say('Бот не настроен: нужны TELEGRAM_BOT_TOKEN и PUBLIC_URL с https.');
  } else {
    const r = await runDaily({ db: pool, config, log });
    if (r.sent || r.blocked || r.failed || process.stdout.isTTY) {
      say(`Отправлено: ${r.sent}, бот заблокирован: ${r.blocked}, ошибок: ${r.failed}.`);
    }
  }
} catch (err) {
  say(`Ежедневные сообщения не отправлены: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
