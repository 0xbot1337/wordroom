// Server configuration from environment variables (see ../../.env.example).
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVER_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = JSON.parse(readFileSync(resolve(SERVER_DIR, 'package.json'), 'utf8')).version;

function bool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value).trim());
}

function int(value, fallback, { min = -Infinity, max = Infinity, name = 'value' } = {}) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Invalid ${name}: expected an integer in [${min}, ${max}]`);
  }
  return n;
}

function origin(url, name) {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    throw new Error(`Invalid ${name}: ${url} is not an absolute URL`);
  }
}

/**
 * Builds the config object. `overrides` (deep-merged one level) is used by tests.
 * @param {Record<string, string|undefined>} env
 */
export function loadConfig(env = process.env, overrides = {}) {
  const nodeEnv = env.NODE_ENV || 'development';
  const production = nodeEnv === 'production';
  const publicUrl = (env.PUBLIC_URL || '').trim().replace(/\/+$/, '') || null;
  const allowedOrigins = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => origin(s, 'ALLOWED_ORIGINS'));
  // Copies of the site without a server: they may only post remarks about the material, without credentials.
  const reportOrigins = (env.REPORT_ORIGINS ?? 'https://0xbot1337.github.io')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => origin(s, 'REPORT_ORIGINS'));
  const webDist = env.WEB_DIST || '../web/dist';
  const trustProxyRaw = (env.TRUST_PROXY || '').trim();
  let trustProxy = false;
  if (trustProxyRaw) {
    if (/^(true|yes|on)$/i.test(trustProxyRaw)) trustProxy = true;
    else if (/^(false|no|off|0)$/i.test(trustProxyRaw)) trustProxy = false;
    else if (/^\d+$/.test(trustProxyRaw)) trustProxy = Number(trustProxyRaw); // number of hops
    else trustProxy = trustProxyRaw; // comma-separated IPs/CIDRs
  }

  const config = {
    nodeEnv,
    production,
    databaseUrl: env.DATABASE_URL || null,
    port: int(env.PORT, 8787, { min: 0, max: 65535, name: 'PORT' }),
    host: env.HOST || (production ? '0.0.0.0' : 'localhost'), // 'localhost' = both 127.0.0.1 and ::1
    publicUrl,
    publicOrigin: origin(publicUrl, 'PUBLIC_URL'),
    allowedOrigins,
    reportOrigins,
    cookieSecure: bool(env.COOKIE_SECURE, production),
    sessionDays: int(env.SESSION_DAYS, 60, { min: 1, max: 3650, name: 'SESSION_DAYS' }),
    telegramBotToken: (env.TELEGRAM_BOT_TOKEN || '').trim() || null,
    telegramBot: bool(env.TELEGRAM_BOT, true),
    // Optional: the bot's @username for t.me links (otherwise asked from Telegram with getMe).
    telegramBotUsername: (env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '') || null,
    googleClientId: (env.GOOGLE_CLIENT_ID || '').trim() || null,
    googleClientSecret: (env.GOOGLE_CLIENT_SECRET || '').trim() || null,
    // webhook needs an https PUBLIC_URL reachable by Telegram; polling suits local development.
    telegramBotMode: ['webhook', 'polling'].includes((env.TELEGRAM_BOT_MODE || '').trim())
      ? env.TELEGRAM_BOT_MODE.trim()
      : production && (publicUrl || '').startsWith('https://') ? 'webhook' : 'polling',
    smtpUrl: (env.SMTP_URL || '').trim() || null,
    mailFrom: (env.MAIL_FROM || '').trim() || null,
    // Subscription payments through ERIP (src/payments). Nothing set = payments are off, the site works.
    payments: {
      provider: (env.ERIP_PROVIDER || '').trim().toLowerCase() || ((env.ERIP_SERVICE_PATH || '').trim() ? 'manual' : null),
      servicePath: (env.ERIP_SERVICE_PATH || '').trim().slice(0, 300) || null,
      notifySecret: (env.ERIP_NOTIFY_SECRET || '').trim() || null,
    },
    webDist: isAbsolute(webDist) ? webDist : resolve(SERVER_DIR, webDist),
    trustProxy,
    logLevel: env.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
    rateLimit: {
      global: int(env.RATE_LIMIT_MAX, 300, { min: 1, name: 'RATE_LIMIT_MAX' }),
      auth: int(env.AUTH_RATE_LIMIT_MAX, 10, { min: 1, name: 'AUTH_RATE_LIMIT_MAX' }),
      timeWindow: 60_000,
    },
    // Failed sign-ins per account (any IP) before the account is refused for the rest of the window.
    loginThrottle: { max: 20, windowMs: 15 * 60_000 },
    // Per-account sync storage limits (keys, total value bytes, reviews). A power user with every word of the
    // dictionary in progress needs about 20 000 keys / 10 MB and gains a few hundred thousand reviews over years.
    syncQuota: {
      keys: int(env.SYNC_MAX_KEYS, 200_000, { min: 1, name: 'SYNC_MAX_KEYS' }),
      bytes: int(env.SYNC_MAX_BYTES, 64 * 1024 * 1024, { min: 1, name: 'SYNC_MAX_BYTES' }),
      reviews: int(env.SYNC_MAX_REVIEWS, 1_000_000, { min: 1, name: 'SYNC_MAX_REVIEWS' }),
    },
    version: VERSION,
  };
  for (const [k, v] of Object.entries(overrides)) {
    config[k] = v && typeof v === 'object' && !Array.isArray(v) && config[k] && typeof config[k] === 'object'
      ? { ...config[k], ...v }
      : v;
  }
  if (overrides.publicUrl !== undefined) config.publicOrigin = origin(config.publicUrl, 'PUBLIC_URL');
  return config;
}
