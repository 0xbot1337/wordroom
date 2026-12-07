// Loads pipeline/out/words.ndjson (ARCHITECTURE.md §2.9) into the `words` table. Idempotent upsert.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const COLUMNS = ['id', 'en', 'level', 'pos', 'ru', 'ipa', 'rank', 'topic', 'audio', 'ex'];
// Top-level fields that have no column (e.g. lsrc, exRu, variants) are kept inside `details`.
const SKIP_EXTRA = new Set([...COLUMNS, 'details']);

const UPSERT_SQL = `
INSERT INTO words AS w (id, en, level, pos, ru, ipa, rank, topic, audio, ex, details)
SELECT id, en, level, pos, ru, ipa, rank, topic, audio, ex, details
FROM jsonb_to_recordset($1::jsonb) AS x(
  id text, en text, level text, pos text, ru text, ipa text, rank integer,
  topic text, audio text, ex text, details jsonb)
ON CONFLICT (id) DO UPDATE SET
  en = EXCLUDED.en, level = EXCLUDED.level, pos = EXCLUDED.pos, ru = EXCLUDED.ru,
  ipa = EXCLUDED.ipa, rank = EXCLUDED.rank, topic = EXCLUDED.topic, audio = EXCLUDED.audio,
  ex = EXCLUDED.ex, details = EXCLUDED.details
WHERE (w.en, w.level, w.pos, w.ru, w.ipa, w.rank, w.topic, w.audio, w.ex, w.details)
  IS DISTINCT FROM
  (EXCLUDED.en, EXCLUDED.level, EXCLUDED.pos, EXCLUDED.ru, EXCLUDED.ipa, EXCLUDED.rank,
   EXCLUDED.topic, EXCLUDED.audio, EXCLUDED.ex, EXCLUDED.details)
RETURNING (xmax = 0) AS inserted`;

function toRow(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.id !== 'string' || !entry.id || typeof entry.en !== 'string' || !entry.en) return null;
  const row = {};
  for (const c of COLUMNS) row[c] = entry[c] ?? null;
  if (row.rank !== null && !Number.isInteger(row.rank)) row.rank = null;
  for (const c of ['level', 'pos', 'ru', 'ipa', 'topic', 'audio', 'ex']) {
    if (row[c] !== null && typeof row[c] !== 'string') row[c] = String(row[c]);
  }
  const details = entry.details && typeof entry.details === 'object' ? { ...entry.details } : {};
  for (const [k, v] of Object.entries(entry)) {
    if (!SKIP_EXTRA.has(k) && v !== undefined && !(k in details)) details[k] = v;
  }
  row.details = Object.keys(details).length ? details : null;
  return row;
}

/**
 * @param {import('pg').Pool} pool
 * @param {string} file path to words.ndjson
 * @param {{batchSize?: number, log?: (msg: string) => void}} [options]
 */
export async function seedWordsFromFile(pool, file, { batchSize = 1000, log = () => {} } = {}) {
  const stats = { read: 0, inserted: 0, updated: 0, unchanged: 0, skipped: 0, duplicates: 0, total: 0 };
  let batch = new Map();

  const flush = async () => {
    if (!batch.size) return;
    const rows = [...batch.values()];
    batch = new Map();
    const { rows: result } = await pool.query(UPSERT_SQL, [JSON.stringify(rows)]);
    const inserted = result.filter((r) => r.inserted).length;
    stats.inserted += inserted;
    stats.updated += result.length - inserted;
    stats.unchanged += rows.length - result.length;
  };

  const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  let lineNo = 0;
  for await (const line of lines) {
    lineNo++;
    const text = line.trim();
    if (!text) continue;
    stats.read++;
    let row = null;
    try {
      row = toRow(JSON.parse(text));
    } catch {
      row = null;
    }
    if (!row) {
      stats.skipped++;
      if (stats.skipped <= 5) log(`строка ${lineNo}: пропущена (нет id/en или неверный JSON)`);
      continue;
    }
    if (batch.has(row.id)) stats.duplicates++;
    batch.set(row.id, row);
    if (batch.size >= batchSize) await flush();
  }
  await flush();
  // Fresh planner statistics after a bulk load keep the trigram indexes in use.
  if (stats.inserted || stats.updated) await pool.query('ANALYZE words');
  stats.total = (await pool.query('SELECT count(*)::int AS n FROM words')).rows[0].n;
  return stats;
}
