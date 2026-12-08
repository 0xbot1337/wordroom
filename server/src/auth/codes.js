// 6-digit one-time codes (email sign-up, linking, Telegram sign-in). Stored only as a salted sha256; every
// code allows MAX_ATTEMPTS wrong guesses, so guessing one (1 in 10^6 per try) is not practical.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

export const CODE_TTL_MINUTES = 15;
export const MAX_ATTEMPTS = 5;
export const CODE_PATTERN = '^[ ]*[0-9]{6}[ ]*$';

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** @param {string} salt what the code is bound to (an email, a request id) @param {string} code */
export const hashCode = (salt, code) => createHash('sha256').update(`${salt}\n${String(code).trim()}`).digest();

export function codeMatches(storedHash, salt, code) {
  const given = hashCode(salt, code);
  return Buffer.isBuffer(storedHash) && storedHash.length === given.length && timingSafeEqual(storedHash, given);
}
