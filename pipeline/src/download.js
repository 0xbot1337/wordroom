// Downloads every open source used by the dictionary build into pipeline/cache/.
// Resumable (HTTP Range into a .part file) and skippable (an existing complete file is kept).
// Files already fetched during research (C:/Users/PC/tools/scratch/dictsrc) are copied instead.
// Usage: node src/download.js [--only id1,id2] [--force]
import { createWriteStream, existsSync, mkdirSync, statSync, renameSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { CACHE_DIR, SOURCE_FILES } from './sources.js';

const SCRATCH = process.env.WORDROOM_SCRATCH || 'C:/Users/PC/tools/scratch/dictsrc';

function fmt(n) { return (n / 1048576).toFixed(1) + ' MB'; }

async function fetchResumable(url, dest, expectedSize) {
  const part = dest + '.part';
  for (let attempt = 1; attempt <= 6; attempt++) {
    const have = existsSync(part) ? statSync(part).size : 0;
    if (expectedSize && have === expectedSize) { renameSync(part, dest); return; }
    const headers = { 'user-agent': 'wordroom-pipeline/2.0 (open dictionary build)' };
    if (have > 0) headers.range = `bytes=${have}-`;
    try {
      const res = await fetch(url, { headers, redirect: 'follow' });
      if (res.status === 416) { renameSync(part, dest); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const append = have > 0 && res.status === 206;
      const total = Number(res.headers.get('content-length') || 0) + (append ? have : 0);
      let done = append ? have : 0;
      let lastLog = Date.now();
      const body = Readable.fromWeb(res.body);
      body.on('data', (c) => {
        done += c.length;
        if (Date.now() - lastLog > 15000) { lastLog = Date.now(); console.log(`  ${dest.split(/[\\/]/).pop()}: ${fmt(done)} / ${total ? fmt(total) : '?'}`); }
      });
      await pipeline(body, createWriteStream(part, { flags: append ? 'a' : 'w' }));
      const size = statSync(part).size;
      if (total && size !== total && !res.headers.get('content-encoding')) throw new Error(`short read ${size} != ${total}`);
      renameSync(part, dest);
      return;
    } catch (e) {
      console.warn(`  attempt ${attempt} failed: ${e.message}`);
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  throw new Error(`download failed: ${url}`);
}

export async function downloadAll({ only = null, force = false } = {}) {
  mkdirSync(CACHE_DIR, { recursive: true });
  for (const src of SOURCE_FILES) {
    if (only && !only.includes(src.id)) continue;
    const dest = join(CACHE_DIR, src.file);
    if (!force && existsSync(dest) && statSync(dest).size > 0) { console.log(`ok   ${src.id} (${fmt(statSync(dest).size)})`); continue; }
    const scratch = src.scratch && join(SCRATCH, src.scratch);
    if (scratch && existsSync(scratch)) {
      copyFileSync(scratch, dest);
      console.log(`copy ${src.id} <- ${scratch}`);
      continue;
    }
    console.log(`get  ${src.id} <- ${src.url}`);
    const t = Date.now();
    await fetchResumable(src.url, dest, src.size);
    console.log(`     ${src.id} done in ${((Date.now() - t) / 1000).toFixed(0)} s (${fmt(statSync(dest).size)})`);
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('download.js')) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--only');
  const only = oi >= 0 ? args[oi + 1].split(',') : null;
  downloadAll({ only, force: args.includes('--force') }).catch((e) => { console.error(e); process.exit(1); });
}
