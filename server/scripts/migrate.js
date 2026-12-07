#!/usr/bin/env node
// Usage: npm run migrate -w server   (reads DATABASE_URL from server/.env or the environment)
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const config = loadConfig();
const pool = createPool(config, { max: 1 });
try {
  const applied = await migrate(pool, { log: (m) => console.log(m) });
  console.log(applied.length ? `Миграции применены: ${applied.join(', ')}` : 'База уже в актуальном состоянии.');
} catch (err) {
  console.error(`Ошибка миграции: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
