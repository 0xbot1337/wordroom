#!/usr/bin/env node
// Rebuilds the server seed file (pipeline/out/words.ndjson format, ARCHITECTURE.md §2.9) from the
// published data in web/public/data, so a server can be seeded from a plain git checkout without
// running the dictionary pipeline.
// Usage: node scripts/words-from-data.js [dataDir] [outFile]
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { resolve } from 'node:path';
import { SERVER_DIR } from '../src/config.js';

const dataDir = resolve(process.argv[2] || resolve(SERVER_DIR, '../web/public/data'));
const outFile = resolve(process.argv[3] || resolve(SERVER_DIR, '../pipeline/out/words.ndjson'));
const read = (rel) => JSON.parse(readFileSync(resolve(dataDir, rel), 'utf8'));

const manifest = read('manifest.json');
mkdirSync(dirname(outFile), { recursive: true });
const out = createWriteStream(outFile);
let count = 0;
for (const level of manifest.levels) {
  const { words } = read(manifest.files.levels[level]);
  const chunks = (manifest.files.details[level] || []).map((f) => read(f));
  words.forEach((w, ix) => {
    const details = chunks[Math.floor(ix / manifest.chunkSize)]?.[w.id];
    const { id, en, pos, ru, ipa, rank, lsrc, audio, ex, exRu, variants, topic } = w;
    const row = { id, en, pos, ru, ipa, rank, lsrc, topic, audio, ex, exRu, variants, level };
    for (const k of Object.keys(row)) if (row[k] === undefined) delete row[k];
    if (details) row.details = details;
    out.write(JSON.stringify(row) + '\n');
    count++;
  });
}
out.end(() => console.log(`Записано ${count} слов в ${outFile}`));
