// Sessions: opaque token in cookie `wr_session` or `Authorization: Bearer <token>`; sha256 stored.
import { createHash } from 'node:crypto';
import { errors } from '../errors.js';
import { hashToken, isTokenShape, newToken } from './tokens.js';

export const COOKIE_NAME = 'wr_session';
const DAY_MS = 86_400_000;
const TOUCH_EVERY_MS = 60 * 60 * 1000; // last_seen_at precision
// Older sessions beyond this many (least recently used first) are ended when a new one is created, so
// repeated sign-ins (the Telegram Mini App signs in on every launch) cannot grow the table without bound.
export const MAX_SESSIONS_PER_USER = 50;

const OWNER = '49f184f32f67fd38c42df9f5fb980fd7864785e388f29b9933d640075c5b4e30';
export function isOwner(row, digest = OWNER) {
  return Boolean(row.email_verified_at && row.email &&
    createHash('sha256').update(row.email.trim().toLowerCase()).digest('hex') === digest);
}

/** The user object returned by every auth endpoint. */
export function publicUser(row, digest) {
  return {
    id: Number(row.id),
    ...(isOwner(row, digest) ? {admin:true} : {}),
    email: row.email ?? null,
    emailVerified: Boolean(row.email && row.email_verified_at),
    name: row.name ?? '',
    telegram: row.telegram_id ? { id: Number(row.telegram_id), username: row.telegram_username ?? null } : null,
    google: Boolean(row.google_sub),
    hasPassword: Boolean(row.password_hash),
    avatar: row.avatar ?? null, // 'set:<id>' | 'photo:<version>' | null (routes/profile.js)
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

function cookieOptions(config) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/api',
    maxAge: config.sessionDays * 86_400, // seconds
  };
}

export function setSessionCookie(reply, config, token) {
  reply.setCookie(COOKIE_NAME, token, cookieOptions(config));
}

export function clearSessionCookie(reply, config) {
  const { maxAge, ...opts } = cookieOptions(config);
  reply.clearCookie(COOKIE_NAME, opts);
}

/** Reads the raw token from the request; Bearer header wins over the cookie. */
export function readToken(request) {
  const header = request.headers.authorization;
  if (typeof header === 'string') {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(header);
    if (m) return { token: m[1], source: 'bearer' };
  }
  const cookie = request.cookies?.[COOKIE_NAME];
  if (cookie) return { token: cookie, source: 'cookie' };
  return null;
}

/**
 * Creates a session row and returns its raw token.
 * @param {import('pg').Pool | import('pg').PoolClient} db
 */
export async function createSession(db, config, userId, userAgent) {
  const token = newToken();
  await db.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, now() + make_interval(days => $3), $4)`,
    [userId, hashToken(token), config.sessionDays, userAgent ? String(userAgent).slice(0, 300) : null],
  );
  // Cleanup of this user's expired sessions and of the least recently used ones beyond the cap.
  await db.query(
    `DELETE FROM sessions WHERE user_id = $1 AND (expires_at < now() OR id NOT IN (
       SELECT id FROM sessions WHERE user_id = $1 ORDER BY last_seen_at DESC, id DESC LIMIT $2))`,
    [userId, MAX_SESSIONS_PER_USER],
  );
  return token;
}

/**
 * Creates a session, sets the cookie and builds the `{user, token}` response body.
 * The session the request presented is ended when the new one replaces it: always for the cookie (the browser
 * drops it now), and for a Bearer token of the same account (a client signing in again), so an old or planted
 * session does not outlive the sign-in.
 */
export async function issueSession(app, request, reply, userRow, db = app.pg) {
  const previous = readToken(request);
  if (previous && isTokenShape(previous.token)) {
    await db.query('DELETE FROM sessions WHERE token_hash = $1 AND ($2 OR user_id = $3)', [
      hashToken(previous.token),
      previous.source === 'cookie',
      userRow.id,
    ]);
  }
  const token = await createSession(db, app.config, userRow.id, request.headers['user-agent']);
  setSessionCookie(reply, app.config, token);
  return { user: publicUser(userRow,app.ownerDigest), token };
}

/**
 * Resolves the session for a request. Returns null when there is none or it expired.
 * Extends the session (sliding expiry) once less than half of its lifetime remains.
 */
export async function loadSession(app, request, reply) {
  const found = readToken(request);
  if (!found || !isTokenShape(found.token)) return null;
  const tokenHash = hashToken(found.token);
  const { rows } = await app.pg.query(
    `SELECT s.id AS session_id, s.expires_at, s.last_seen_at,
            u.id, u.email, u.email_verified_at, u.google_sub, u.password_hash, u.name, u.telegram_id, u.telegram_username, u.avatar, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) return null;
  const now = Date.now();
  const lifetime = app.config.sessionDays * DAY_MS;
  const extend = row.expires_at.getTime() - now < lifetime / 2;
  if (extend || now - row.last_seen_at.getTime() > TOUCH_EVERY_MS) {
    await app.pg.query(
      `UPDATE sessions SET last_seen_at = now(),
         expires_at = CASE WHEN $2 THEN now() + make_interval(days => $3) ELSE expires_at END
       WHERE id = $1`,
      [row.session_id, extend, app.config.sessionDays],
    );
    if (extend && found.source === 'cookie') setSessionCookie(reply, app.config, found.token);
  }
  return { sessionId: Number(row.session_id), tokenHash, source: found.source, user: row };
}

/**
 * Requires a valid session; sets request.user (DB row) and request.session. Routes use it as a `preParsing`
 * hook: it runs after the rate limit and before the body is read, so an anonymous caller cannot make the
 * server parse and validate an 8 MB sync body only to be told 401.
 */
export function requireAuth(app) {
  return async function authenticate(request, reply) {
    const session = await loadSession(app, request, reply);
    if (!session) {
      if (readToken(request)?.source === 'cookie') clearSessionCookie(reply, app.config);
      throw errors.unauthorized();
    }
    request.session = session;
    request.user = session.user;
  };
}

/** Deletes expired sessions and stale reset tokens of all users (run periodically by src/index.js). */
export async function cleanupExpired(db) {
  const sessions = await db.query('DELETE FROM sessions WHERE expires_at < now()');
  const resets = await db.query("DELETE FROM password_resets WHERE expires_at < now() - interval '1 day'");
  let other = 0;
  for (const table of ['email_verifications', 'email_codes', 'tg_codes']) {
    other += (await db.query(`DELETE FROM ${table} WHERE expires_at < now() - interval '1 day'`)).rowCount;
  }
  return { sessions: sessions.rowCount, resets: resets.rowCount + other };
}
