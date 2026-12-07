// Applies server/migrations/*.sql in name order, each in its own transaction.
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { SERVER_DIR } from './config.js';

export const MIGRATIONS_DIR = resolve(SERVER_DIR, 'migrations');
// Arbitrary constant key for pg_advisory_lock so two migrators never run at once.
const LOCK_KEY = 74_221_001;

/**
 * @param {import('pg').Pool} pool
 * @param {{log?: (msg: string) => void, dir?: string}} [options]
 * @returns {Promise<string[]>} versions applied by this run
 */
export async function migrate(pool, { log = () => {}, dir = MIGRATIONS_DIR } = {}) {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const client = await pool.connect();
  const applied = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version    text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query('SELECT version FROM schema_migrations');
    const done = new Set(rows.map((r) => r.version));
    for (const file of files) {
      const version = file.replace(/\.sql$/, '');
      if (done.has(version)) continue;
      const sql = await readFile(resolve(dir, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        err.message = `migration ${file} failed: ${err.message}`;
        throw err;
      }
      applied.push(version);
      log(`applied ${file}`);
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    client.release();
  }
  return applied;
}
