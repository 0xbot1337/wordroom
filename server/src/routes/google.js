// Google sign-in (OpenID Connect, authorization code flow with PKCE).
//   GET /api/auth/google/start?mode=login|link → redirect to Google
//   GET /api/auth/google/callback            → back from Google: signs in (cookie session) or links, then
//                                              redirects to /#/account?google=<result> or ?error=<code>
// The id_token comes straight from Google's token endpoint over TLS, so its claims are trusted without
// checking the signature (OpenID Connect Core 3.1.3.7); aud, iss and exp are still checked.
// Accounts: a Google account is matched by `sub`, then by a Google-verified email (and linked). An existing
// account whose own email was never verified is taken over by the proven owner: its password and sessions
// are removed, so a squatter who registered someone else's address loses access.
import { createHash } from 'node:crypto';
import { issueSession, loadSession } from '../auth/session.js';
import { newToken } from '../auth/tokens.js';
import { withTransaction } from '../db.js';
import { cleanName, normalizeEmail } from './schemas.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const COOKIE = 'wr_google';
const COOKIE_PATH = '/api/auth/google';
const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

class GoogleError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function decodeJwtPayload(jwt) {
  const part = String(jwt).split('.')[1];
  if (!part) throw new GoogleError('google_failed');
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

/** @param {import('fastify').FastifyInstance} app */
export default async function googleRoutes(app) {
  const { config } = app;
  const enabled = () => Boolean(config.googleClientId && config.googleClientSecret);
  const base = (request) =>
    config.publicUrl ||
    (!config.production && LOOPBACK_HOST.test(request.host) ? `${request.protocol}://${request.host}` : null);
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: COOKIE_PATH, maxAge: 600 };
  const back = (reply, request, query) => reply.redirect(`${base(request) ?? ''}/#/account?${new URLSearchParams(query)}`, 302);

  app.get(
    '/api/auth/google/start',
    {
      schema: {
        querystring: { type: 'object', properties: { mode: { type: 'string', enum: ['login', 'link'] } } },
      },
    },
    async (request, reply) => {
      const root = base(request);
      if (!enabled() || !root) return back(reply, request, { error: 'google_disabled' });
      const mode = request.query.mode ?? 'login';
      let uid = null;
      if (mode === 'link') {
        const session = await loadSession(app, request, reply);
        if (!session) return back(reply, request, { error: 'unauthorized' });
        uid = Number(session.user.id);
      }
      const state = newToken();
      const verifier = `${newToken()}${newToken()}`;
      reply.setCookie(COOKIE, JSON.stringify({ state, verifier, mode, uid }), cookieOptions);
      const params = new URLSearchParams({
        client_id: config.googleClientId,
        redirect_uri: `${root}/api/auth/google/callback`,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      return reply.redirect(`${AUTH_URL}?${params}`, 302);
    },
  );

  async function exchange(request, code, verifier) {
    const res = await app.fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: `${base(request)}/api/auth/google/callback`,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.id_token) {
      request.log.warn({ status: res.status, error: json.error }, 'google token exchange failed');
      throw new GoogleError('google_failed');
    }
    const claims = decodeJwtPayload(json.id_token);
    const now = Math.floor(Date.now() / 1000);
    if (
      claims.aud !== config.googleClientId ||
      !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) ||
      !(claims.exp > now) ||
      typeof claims.sub !== 'string' ||
      !claims.sub
    ) {
      throw new GoogleError('google_failed');
    }
    return {
      sub: claims.sub,
      email: claims.email_verified === true && typeof claims.email === 'string' ? normalizeEmail(claims.email) : null,
      name: cleanName(claims.given_name || claims.name || ''),
    };
  }

  /** Sign in: by sub, then by verified email (linking), else a new account. Returns the user row. */
  async function signIn(db, g) {
    const { rows: [bySub] } = await db.query('SELECT * FROM users WHERE google_sub = $1 FOR UPDATE', [g.sub]);
    if (bySub) return bySub;
    if (g.email) {
      const { rows: [byEmail] } = await db.query('SELECT * FROM users WHERE email = $1 FOR UPDATE', [g.email]);
      if (byEmail) {
        const unproven = !byEmail.email_verified_at;
        if (unproven) await db.query('DELETE FROM sessions WHERE user_id = $1', [byEmail.id]);
        const { rows: [user] } = await db.query(
          `UPDATE users SET google_sub = $2, email_verified_at = COALESCE(email_verified_at, now()),
                  password_hash = CASE WHEN $3 THEN NULL ELSE password_hash END, updated_at = now()
            WHERE id = $1 RETURNING *`,
          [byEmail.id, g.sub, unproven],
        );
        return user;
      }
    }
    const { rows: [user] } = await db.query(
      `INSERT INTO users (google_sub, email, email_verified_at, name) VALUES ($1, $2, CASE WHEN $2::text IS NULL THEN NULL ELSE now() END, $3)
       RETURNING *`,
      [g.sub, g.email, g.name],
    );
    return user;
  }

  /** Link to the signed-in account. Returns the user row. */
  async function link(db, uid, g) {
    const { rows: [other] } = await db.query('SELECT id FROM users WHERE google_sub = $1 AND id <> $2', [g.sub, uid]);
    if (other) throw new GoogleError('google_taken');
    const { rows: [me] } = await db.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [uid]);
    if (!me) throw new GoogleError('unauthorized');
    if (me.google_sub && me.google_sub !== g.sub) throw new GoogleError('google_conflict');
    // A Telegram-only account gets the Google address too, when no other account uses it.
    let email = null;
    if (!me.email && g.email) {
      const { rows } = await db.query('SELECT 1 FROM users WHERE email = $1', [g.email]);
      if (!rows.length) email = g.email;
    }
    const { rows: [user] } = await db.query(
      `UPDATE users SET google_sub = $2, email = COALESCE(email, $3),
              email_verified_at = CASE WHEN $3::text IS NOT NULL THEN now() ELSE email_verified_at END, updated_at = now()
        WHERE id = $1 RETURNING *`,
      [uid, g.sub, email],
    );
    return user;
  }

  app.get('/api/auth/google/callback', async (request, reply) => {
    let saved = null;
    try {
      saved = JSON.parse(request.cookies?.[COOKIE] ?? 'null');
    } catch {
      // tampered or missing
    }
    reply.clearCookie(COOKIE, { path: COOKIE_PATH });
    const { code, state, error } = request.query ?? {};
    if (error) return back(reply, request, { error: error === 'access_denied' ? 'google_cancelled' : 'google_failed' });
    if (!enabled()) return back(reply, request, { error: 'google_disabled' });
    if (!saved?.state || typeof state !== 'string' || state !== saved.state || typeof code !== 'string') {
      return back(reply, request, { error: 'google_state' });
    }
    try {
      const g = await exchange(request, code, saved.verifier);
      if (saved.mode === 'link') {
        const session = await loadSession(app, request, reply);
        if (!session || Number(session.user.id) !== Number(saved.uid)) throw new GoogleError('unauthorized');
        await withTransaction(app.pg, (db) => link(db, saved.uid, g));
        return back(reply, request, { google: 'linked' });
      }
      await withTransaction(app.pg, async (db) => issueSession(app, request, reply, await signIn(db, g), db));
      return back(reply, request, { google: 'signed-in' });
    } catch (err) {
      if (!(err instanceof GoogleError)) request.log.error({ err: { message: err.message } }, 'google sign-in failed');
      return back(reply, request, { error: err instanceof GoogleError ? err.code : 'google_failed' });
    }
  });
}
