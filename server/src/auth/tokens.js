// Opaque random tokens (sessions, password resets). Only the sha256 hash is stored.
import { createHash, randomBytes } from 'node:crypto';

/** 32 random bytes, base64url (43 chars). */
export function newToken() {
  return randomBytes(32).toString('base64url');
}

/** @param {string} token @returns {Buffer} */
export function hashToken(token) {
  return createHash('sha256').update(String(token), 'utf8').digest();
}

export const TOKEN_PATTERN = '^[A-Za-z0-9_-]{43}$';
const TOKEN_RE = new RegExp(TOKEN_PATTERN);
export const isTokenShape = (t) => typeof t === 'string' && TOKEN_RE.test(t);
