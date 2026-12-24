// Test support: a fresh database `wordroom_test` per test file, an app factory and small HTTP helpers.
//
// Connection (first match wins):
//   TEST_ADMIN_DATABASE_URL   superuser URL (CI), e.g. postgres://postgres:postgres@localhost:5432/postgres
//   otherwise                 postgres@localhost:5432 with the password from C:/Users/PC/tools/pg-postgres-password.txt
// The app itself connects as role `wordroom` when C:/Users/PC/tools/pg-wordroom-password.txt exists
// (the same rights as in development), else as the admin user. TEST_DATABASE_URL overrides that.
// DATABASE_URL from server/.env is deliberately ignored, so tests never touch the dev database.
import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { hashCode } from '../src/auth/codes.js';
import { normalizeEmail } from '../src/routes/schemas.js';
import { migrate } from '../src/migrations.js';

export const TEST_DB = process.env.TEST_DB_NAME || 'wordroom_test';
const SUPERUSER_PASSWORD_FILE = process.env.PG_SUPERUSER_PASSWORD_FILE || 'C:/Users/PC/tools/pg-postgres-password.txt';
const APP_PASSWORD_FILE = process.env.PG_APP_PASSWORD_FILE || 'C:/Users/PC/tools/pg-wordroom-password.txt';

const readSecret = (file) => readFileSync(file, 'utf8').trim();

function withDb(url, name) {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

function adminUrl() {
  if (process.env.TEST_ADMIN_DATABASE_URL) return process.env.TEST_ADMIN_DATABASE_URL;
  const password = existsSync(SUPERUSER_PASSWORD_FILE) ? readSecret(SUPERUSER_PASSWORD_FILE) : 'postgres';
  return `postgres://postgres:${encodeURIComponent(password)}@localhost:5432/postgres`;
}

function appUrl(admin) {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (!process.env.TEST_ADMIN_DATABASE_URL && existsSync(APP_PASSWORD_FILE)) {
    const u = new URL(withDb(admin, TEST_DB));
    u.username = 'wordroom';
    u.password = readSecret(APP_PASSWORD_FILE); // the URL setter percent-encodes
    return u.toString();
  }
  return withDb(admin, TEST_DB);
}

/**
 * Drops and recreates wordroom_test, creates the extensions as superuser and applies migrations.
 * @returns {Promise<{skip: string|false, pool?: pg.Pool, databaseUrl?: string, teardown: () => Promise<void>}>}
 */
export async function setupTestDb() {
  const admin = adminUrl();
  const databaseUrl = appUrl(admin);
  const client = new pg.Client({ connectionString: admin, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
  } catch (err) {
    // In CI a missing database is a failure, not a skip.
    if (process.env.CI) throw new Error(`PostgreSQL is not reachable: ${err.message}`);
    return {
      skip: `PostgreSQL недоступен (${err.message}). Запусти базу: powershell tools/start-db.ps1`,
      teardown: async () => {},
    };
  }
  try {
    await client.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
    const owner = decodeURIComponent(new URL(databaseUrl).username);
    const adminUser = decodeURIComponent(new URL(admin).username);
    const ownerClause = owner && owner !== adminUser ? ` OWNER ${client.escapeIdentifier(owner)}` : '';
    // pg_trgm only sees Cyrillic letters when LC_CTYPE is a real UTF-8 locale (not "C"), so the test
    // database gets one explicitly: Windows names first, then glibc/musl names, then the cluster default.
    let created = false;
    for (const locale of ['en-US', 'C.UTF-8', 'en_US.UTF-8', 'en_US.utf8']) {
      try {
        await client.query(`CREATE DATABASE ${TEST_DB}${ownerClause} TEMPLATE template0 ENCODING 'UTF8' LOCALE '${locale}'`);
        created = true;
        break;
      } catch {
        // locale not available on this platform: try the next one
      }
    }
    if (!created) await client.query(`CREATE DATABASE ${TEST_DB}${ownerClause}`);
  } finally {
    await client.end();
  }
  const ext = new pg.Client({ connectionString: withDb(admin, TEST_DB) });
  await ext.connect();
  await ext.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  await ext.query('CREATE EXTENSION IF NOT EXISTS citext');
  await ext.end();

  const pool = createPool({ databaseUrl }, { max: 5 });
  await migrate(pool);
  return {
    skip: false,
    pool,
    databaseUrl,
    async teardown() {
      await pool.end();
      const c = new pg.Client({ connectionString: admin });
      await c.connect();
      await c.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`).catch(() => {});
      await c.end();
    },
  };
}

/**
 * Builds an app against the test database. Rate limits are high unless overridden.
 * @param {{pool: pg.Pool, databaseUrl: string}} db
 */
export async function makeApp(db, { env = {}, config = {}, onMail, mailer, fetchImpl, testOwnerDigest } = {}) {
  const cfg = loadConfig(
    { NODE_ENV: 'test', DATABASE_URL: db.databaseUrl, WEB_DIST: 'Z:/nonexistent/wordroom-web-dist', ...env },
    { rateLimit: { global: 100_000, auth: 100_000 }, ...config },
  );
  return buildApp({ config: cfg, pool: db.pool, logger: false, onMail, mailer, fetchImpl, testOwnerDigest });
}

export const bearer = (token) => ({ authorization: `Bearer ${token}` });

let counter = 0;
export const uniqueEmail = (prefix = 'user') => `${prefix}${Date.now().toString(36)}${++counter}@example.com`;

export const TEST_CODE = '123456';

/** Asks for a sign-up code and replaces it with TEST_CODE (the mailed one is random). */
export async function startRegistration(app, email) {
  await app.pg.query('DELETE FROM email_codes WHERE email = $1', [normalizeEmail(email)]); // no resend wait in tests
  const res = await app.inject({ method: 'POST', url: '/api/auth/register/start', payload: { email } });
  if (res.statusCode !== 200) return res;
  await app.pg.query("UPDATE email_codes SET code_hash = $2 WHERE email = $1 AND purpose = 'register' AND used_at IS NULL", [
    normalizeEmail(email),
    hashCode(normalizeEmail(email), TEST_CODE),
  ]);
  return res;
}

/** Registers a user (code step included) and returns {token, user, cookie}. */
export async function register(app, { email = uniqueEmail(), password = 'correct horse 1', name = 'Тест' } = {}) {
  const started = await startRegistration(app, email);
  if (started.statusCode !== 200) throw new Error(`register/start failed: ${started.statusCode} ${started.body}`);
  const res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, code: TEST_CODE, password, name } });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.statusCode} ${res.body}`);
  const body = res.json();
  return { ...body, email, password, cookie: res.cookies.find((c) => c.name === 'wr_session') };
}

/** Logs in again (a second device) and returns the token. */
export async function login(app, email, password) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  return res.json().token;
}
