// Prints words that learners met or added and the dictionary does not have, most frequent first.
// Usage: node --env-file-if-exists=.env scripts/word-list.js [limit]   (tab-separated: spelling, times)
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { pendingWords } from '../src/routes/suggestions.js';

const pool = createPool(loadConfig());
try {
  const rows = await pendingWords(pool, Number(process.argv[2]) || 5000);
  for (const r of rows) console.log(`${r.spelling}\t${r.votes}`);
  console.error(`${rows.length} words`);
} finally {
  await pool.end();
}
