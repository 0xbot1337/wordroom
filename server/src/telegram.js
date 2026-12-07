// Telegram Mini App initData validation, exactly as described in
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
//   secret_key       = HMAC_SHA256(key = "WebAppData", msg = bot_token)
//   data_check_string = every received field except `hash`, sorted by key, "key=value" joined by "\n"
//   valid            = hex(HMAC_SHA256(key = secret_key, msg = data_check_string)) == hash
import { createHmac, timingSafeEqual } from 'node:crypto';

export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;
const FUTURE_SKEW_SEC = 5 * 60;

export class InitDataError extends Error {
  /** @param {'malformed'|'bad_hash'|'expired'|'no_user'} reason */
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

export function secretKey(botToken) {
  return createHmac('sha256', 'WebAppData').update(botToken).digest();
}

export function dataCheckString(params) {
  return [...params.entries()]
    .filter(([k]) => k !== 'hash')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

/** Signs fields the way Telegram does (used by tests and local tooling). */
export function signInitData(fields, botToken) {
  const params = new URLSearchParams(fields);
  params.delete('hash');
  const hash = createHmac('sha256', secretKey(botToken)).update(dataCheckString(params)).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

/**
 * Validates `Telegram.WebApp.initData`. Throws InitDataError when invalid.
 * @param {string} initData raw query string
 * @param {string} botToken
 * @param {{now?: number, maxAgeSec?: number}} [options] now in ms
 * @returns {{user: {id:number, first_name?:string, last_name?:string, username?:string, language_code?:string},
 *            authDate: number, queryId: string|null, startParam: string|null}}
 */
export function validateInitData(initData, botToken, { now = Date.now(), maxAgeSec = INIT_DATA_MAX_AGE_SEC } = {}) {
  if (typeof initData !== 'string' || !initData || initData.length > 8192) {
    throw new InitDataError('malformed', 'initData is empty or too long');
  }
  if (!botToken) throw new Error('Telegram bot token is not configured');
  const params = new URLSearchParams(initData);
  const seen = new Set();
  for (const k of params.keys()) {
    if (seen.has(k)) throw new InitDataError('malformed', `duplicate field ${k}`);
    seen.add(k);
  }
  const hash = params.get('hash') ?? '';
  if (!/^[0-9a-f]{64}$/i.test(hash)) throw new InitDataError('malformed', 'hash missing');

  const expected = createHmac('sha256', secretKey(botToken)).update(dataCheckString(params)).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) throw new InitDataError('bad_hash', 'hash mismatch');

  const authDate = Number(params.get('auth_date'));
  if (!Number.isInteger(authDate) || authDate <= 0) throw new InitDataError('malformed', 'auth_date missing');
  const nowSec = Math.floor(now / 1000);
  if (nowSec - authDate > maxAgeSec) throw new InitDataError('expired', 'initData is older than 24 h');
  if (authDate - nowSec > FUTURE_SKEW_SEC) throw new InitDataError('malformed', 'auth_date is in the future');

  let user;
  try {
    user = JSON.parse(params.get('user') ?? 'null');
  } catch {
    throw new InitDataError('no_user', 'user is not JSON');
  }
  if (!user || typeof user !== 'object' || !Number.isSafeInteger(user.id) || user.id <= 0) {
    throw new InitDataError('no_user', 'user.id missing');
  }
  return { user, authDate, queryId: params.get('query_id'), startParam: params.get('start_param') };
}

/** Display name from a Telegram user object. */
export function telegramDisplayName(user) {
  const name = [user.first_name, user.last_name].filter((s) => typeof s === 'string' && s.trim()).join(' ').trim();
  return (name || user.username || '').slice(0, 80);
}
