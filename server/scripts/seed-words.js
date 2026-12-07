#!/usr/bin/env node
// Usage: npm run seed -w server [-- path/to/words.ndjson]
// Default file: pipeline/out/words.ndjson (built by `npm run data`). Safe to run again: rows are upserted.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig, SERVER_DIR } from '../src/config.js';
import { createPool } from '../src/db.js';
import { seedWordsFromFile } from '../src/seed.js';

const file = resolve(process.argv[2] || process.env.WORDS_FILE || resolve(SERVER_DIR, '../pipeline/out/words.ndjson'));
if (!existsSync(file)) {
  console.log(`Файл словаря не найден: ${file}`);
  console.log('Сначала собери словарь: npm run data (результат — pipeline/out/words.ndjson). Пропускаю загрузку.');
  process.exit(0);
}

const config = loadConfig();
const pool = createPool(config, { max: 2 });
const started = Date.now();
try {
  const s = await seedWordsFromFile(pool, file, { log: (m) => console.warn(m) });
  console.log(
    `Готово за ${((Date.now() - started) / 1000).toFixed(1)} с: прочитано ${s.read}, добавлено ${s.inserted}, ` +
      `обновлено ${s.updated}, без изменений ${s.unchanged}, пропущено ${s.skipped}, повторов id ${s.duplicates}. ` +
      `Всего слов в базе: ${s.total}.`,
  );
} catch (err) {
  console.error(`Ошибка загрузки словаря: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
