// PostgreSQL pool and transaction helper.
import pg from 'pg';

// bigint (int8) columns hold ids, revs and ms timestamps — all well below 2^53, so parse them as numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => (v === null ? null : Number(v)));

/**
 * @param {{databaseUrl: string|null}} config
 * @param {{max?: number, log?: object, statementTimeoutMs?: number}} [options] statementTimeoutMs (server only;
 *   migrations and the seed script run without it) also bounds a transaction left idle by a stuck request.
 */
export function createPool(config, options = {}) {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is not set (see .env.example)');
  const timeouts = options.statementTimeoutMs
    ? { statement_timeout: options.statementTimeoutMs, idle_in_transaction_session_timeout: 2 * options.statementTimeoutMs }
    : {};
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: options.max ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'wordroom-server',
    ...timeouts,
  });
  // An idle client error must not crash the process; the next query reconnects.
  pool.on('error', (err) => {
    (options.log ?? console).error({ err: { message: err.message, code: err.code } }, 'postgres pool error');
  });
  return pool;
}

/**
 * Runs fn(client) inside BEGIN/COMMIT; rolls back on error.
 * @template T
 * @param {pg.Pool} pool
 * @param {(client: pg.PoolClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      broken = rollbackErr; // connection is unusable: discard it instead of returning it to the pool
    }
    throw err;
  } finally {
    client.release(broken);
  }
}

/**
 * pg_trgm extracts trigrams only from letters the database LC_CTYPE knows. With LC_CTYPE = C, Cyrillic is
 * ignored and Russian fuzzy search degrades to prefix matching. Returns false in that case.
 */
export async function trigramsSeeCyrillic(db) {
  if (!(await hasTrigrams(db))) return true; // no pg_trgm at all: search uses plain prefix matching
  const { rows } = await db.query('SELECT cardinality(show_trgm($1)) > 0 AS ok', ['кот']);
  return rows[0].ok;
}

/** True when the pg_trgm extension is installed in the current database. */
export async function hasTrigrams(db) {
  const { rows } = await db.query("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') AS ok");
  return rows[0].ok;
}
