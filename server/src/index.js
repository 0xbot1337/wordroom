// Entry point: `npm start -w server` / `npm run dev -w server`.
import { buildApp } from './app.js';
import { cleanupExpired } from './auth/session.js';
import { setupWebhook, startBot } from './bot.js';
import { loadConfig } from './config.js';
import { dailyEnabled, startDailyTimer } from './daily-bot.js';
import { runMonthly } from './monthly.js';
import { runReminders } from './reminders.js';
import { cleanupVisits } from './routes/visits.js';
import { trigramsSeeCyrillic } from './db.js';

const config = loadConfig();
const app = await buildApp({ config });

if (!config.production && config.publicUrl?.startsWith('https://')) {
  app.log.warn(
    'PUBLIC_URL is https but NODE_ENV is not production: cookies are not Secure, localhost origins are trusted ' +
      'and reset links are logged. Set NODE_ENV=production on a public server',
  );
}
if (config.production) {
  if (!config.publicUrl) app.log.warn('PUBLIC_URL is not set: password reset links and the Telegram bot are disabled');
  if (!config.cookieSecure) app.log.warn('COOKIE_SECURE is off in production: session cookies will be sent over plain HTTP');
  if (config.trustProxy === true) {
    app.log.warn(
      'TRUST_PROXY=true trusts every X-Forwarded-For hop, so clients can choose their own IP for rate limits; ' +
        'prefer the number of proxies in front of the server (TRUST_PROXY=1)',
    );
  }
}
if (!app.webDist) app.log.info(`web build not found at ${config.webDist}: serving the API only`);
try {
  if (!(await trigramsSeeCyrillic(app.pg))) {
    app.log.warn(
      'database LC_CTYPE does not classify Cyrillic letters (LC_CTYPE=C?): Russian fuzzy word search falls back to ' +
        'prefix matching. Recreate the database with a UTF-8 locale, see server/README.md',
    );
  }
} catch (err) {
  app.log.warn({ err: { message: err.message } }, 'database check failed');
}

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  app.log.error({ err: { message: err.message, code: err.code } }, 'failed to start');
  process.exit(1);
}

let bot = null;
if (config.telegramBotToken && config.telegramBot) {
  if (!config.publicUrl?.startsWith('https://')) {
    app.log.warn('Telegram bot not started: PUBLIC_URL must be an https:// address (Telegram requires HTTPS for Mini Apps)');
  } else {
    bot = config.telegramBotMode === 'webhook'
      ? setupWebhook({ token: config.telegramBotToken, publicUrl: config.publicUrl, log: app.log })
      : startBot({ token: config.telegramBotToken, publicUrl: config.publicUrl, log: app.log, reply: app.telegramReply });
  }
}

// The daily Telegram message, while this process lives; cron runs scripts/daily-bot.js for the rest of the time.
const daily = dailyEnabled(config) ? startDailyTimer({ db: app.pg, config, log: app.log }) : null;

// Results of the month on the 1st: to Telegram or by mail.
let monthlyRun = null;
const monthly = setInterval(() => {
  const run = { db: app.pg, config, mailer: app.mailer, log: app.log };
  monthlyRun ??= Promise.all([['monthly results', runMonthly], ['reminders', runReminders]].map(([name, job]) => job(run)
    .then((r) => (r.sent || r.failed) && app.log.info(r, name))
    .catch((err) => app.log.warn({ err: { message: err.message } }, `${name}: run failed`))))
    .finally(() => { monthlyRun = null; });
}, 10 * 60_000);
monthly.unref();

// Hourly cleanup of expired sessions and reset tokens.
const cleanup = setInterval(() => {
  cleanupVisits(app.pg).catch((err) => app.log.warn({ err: { message: err.message } }, 'cleanup of visits failed'));
  cleanupExpired(app.pg)
    .then((n) => (n.sessions || n.resets) && app.log.info(n, 'expired sessions and reset tokens removed'))
    .catch((err) => app.log.warn({ err: { message: err.message } }, 'cleanup failed'));
}, 60 * 60 * 1000);
cleanup.unref();

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  clearInterval(cleanup);
  try {
    await Promise.all([bot?.stop(), daily?.stop()]);
    await app.close(); // stops accepting connections, waits for in-flight requests, ends the pg pool
    process.exit(0);
  } catch (err) {
    app.log.error({ err: { message: err.message } }, 'error during shutdown');
    process.exit(1);
  }
}
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
