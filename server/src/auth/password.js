// Password hashing with scrypt (node:crypto). Stored format:
//   scrypt$<N>$<r>$<p>$<salt base64url>$<hash base64url>
// Parameters live in the string, so they can be raised later without breaking old hashes.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errors.js';
import { createKeyedLimiter } from '../limits.js';

const DEFAULTS = { N: 2 ** 15, r: 8, p: 1, keyLen: 64, saltLen: 16 };
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 256;

// scrypt runs on libuv's thread pool (4 threads by default), which static file reads and response compression
// share. At most two hashes run at once, so a flood of sign-ins from many addresses leaves threads for
// everything else; a bounded number wait, the rest get 503.
export const HASH_CONCURRENCY = 2;
export const HASH_QUEUE = 64;
const hashGate = createKeyedLimiter({
  concurrency: HASH_CONCURRENCY,
  queue: HASH_QUEUE,
  busy: () => new ApiError(503, 'unavailable', 'Сервис временно недоступен. Попробуй войти через минуту.'),
});

function scrypt(password, salt, keyLen, { N, r, p }) {
  return hashGate.run('scrypt', () =>
    new Promise((resolve, reject) => {
      // maxmem must exceed 128 * N * r bytes
      scryptCb(password, salt, keyLen, { N, r, p, maxmem: 256 * N * r }, (err, key) =>
        err ? reject(err) : resolve(key),
      );
    }),
  );
}

/** @param {string} password */
export async function hashPassword(password, params = DEFAULTS) {
  const salt = randomBytes(params.saltLen ?? DEFAULTS.saltLen);
  const key = await scrypt(password.normalize('NFC'), salt, params.keyLen ?? DEFAULTS.keyLen, params);
  return ['scrypt', params.N, params.r, params.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/**
 * Constant-time check. Returns false for malformed hashes instead of throwing.
 * @param {string} password
 * @param {string|null|undefined} stored
 */
export async function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (![N, r, p].every((n) => Number.isInteger(n) && n > 0) || N > 2 ** 20 || r > 32 || p > 16) return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (!salt.length || expected.length < 16) return false;
  const actual = await scrypt(String(password).normalize('NFC'), salt, expected.length, { N, r, p });
  return timingSafeEqual(actual, expected);
}

// Used when the account does not exist, so a failed login costs the same time either way.
let dummyHash;
export async function burnPasswordCheck(password) {
  dummyHash ??= await hashPassword('wordroom-dummy-password');
  await verifyPassword(password, dummyHash);
  return false;
}

/** @returns {string|null} Russian error message, or null if the password is acceptable */
export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
    return `Пароль должен быть не короче ${PASSWORD_MIN} символов.`;
  }
  if (password.length > PASSWORD_MAX) return `Пароль должен быть не длиннее ${PASSWORD_MAX} символов.`;
  if (!password.trim()) return 'Пароль не может состоять только из пробелов.';
  return null;
}
