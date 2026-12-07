// Tatoeba eng↔rus sentence pairs with authors (CC BY 2.0 FR). Cached as derived/tatoeba-pairs.jsonl.gz.
import { createReadStream, existsSync, createWriteStream, mkdirSync, renameSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGzip } from 'node:zlib';
import { join } from 'node:path';
import bz2 from 'unbzip2-stream';
import { CACHE_DIR } from '../sources.js';
import { sourcePath, readLines } from './util.js';

const PAIRS = join(CACHE_DIR, 'derived', 'tatoeba-pairs.jsonl.gz');

async function* bzLines(path) {
  const rl = createInterface({ input: createReadStream(path).pipe(bz2()), crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

async function userLanguages(path) {
  // tar.bz2 with one TSV: lang, skill, username, details
  const native = { eng: new Set(), rus: new Set() };
  for await (const raw of bzLines(path)) {
    const line = raw.replace(/^.*?\u0000+(?=[a-z]{3}\t)/, ''); // strip tar header garbage on the first line
    const [lang, skill, user] = line.split('\t');
    if ((lang === 'eng' || lang === 'rus') && skill === '5' && user) native[lang].add(user);
  }
  return native;
}

export async function buildTatoebaPairs(log = console.log) {
  if (existsSync(PAIRS)) return PAIRS;
  mkdirSync(join(CACHE_DIR, 'derived'), { recursive: true });
  const t0 = Date.now();
  const links = new Map();
  for await (const line of bzLines(sourcePath('tatoeba-links'))) {
    const [e, r] = line.split('\t');
    if (!e || !r) continue;
    const ei = +e, ri = +r;
    const l = links.get(ei);
    if (l) l.push(ri); else links.set(ei, [ri]);
  }
  log(`  tatoeba links: ${links.size} eng sentences (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  const rusNeeded = new Set();
  for (const l of links.values()) for (const r of l) rusNeeded.add(r);
  const rus = new Map();
  for await (const line of bzLines(sourcePath('tatoeba-rus'))) {
    const [id, , text, user] = line.split('\t');
    if (rusNeeded.has(+id)) rus.set(+id, [text, user === '\\N' ? '' : user]);
  }
  log(`  tatoeba rus: ${rus.size} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  const native = await userLanguages(sourcePath('tatoeba-users'));
  log(`  tatoeba native users: eng ${native.eng.size}, rus ${native.rus.size}`);
  const gz = createGzip();
  const out = createWriteStream(PAIRS + '.tmp');
  gz.pipe(out);
  let n = 0;
  for await (const line of bzLines(sourcePath('tatoeba-eng'))) {
    const [id, , text, user] = line.split('\t');
    const l = links.get(+id);
    if (!l) continue;
    let best = null, bestScore = -1e9;
    for (const r of l) {
      const rr = rus.get(r);
      if (!rr) continue;
      const sc = (native.rus.has(rr[1]) ? 10 : 0) - Math.abs(rr[0].length - text.length * 1.0) / 20;
      if (sc > bestScore) { bestScore = sc; best = [r, ...rr]; }
    }
    if (!best) continue;
    const u = user === '\\N' ? '' : user;
    const row = [+id, text, u, best[0], best[1], best[2], native.eng.has(u) ? 1 : 0, native.rus.has(best[2]) ? 1 : 0];
    if (!gz.write(JSON.stringify(row) + '\n')) await new Promise((r) => gz.once('drain', r));
    n++;
  }
  gz.end();
  await new Promise((r) => out.on('close', r));
  renameSync(PAIRS + '.tmp', PAIRS);
  log(`  tatoeba pairs: ${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return PAIRS;
}

// -> array of {id, en, author, ruId, ru, ruAuthor, natEn, natRu}
export async function loadTatoebaPairs(log) {
  const path = await buildTatoebaPairs(log);
  const out = [];
  for await (const line of readLines(path)) {
    if (!line) continue;
    const [id, en, author, ruId, ru, ruAuthor, natEn, natRu] = JSON.parse(line);
    out.push({ id, en, author, ruId, ru, ruAuthor, natEn, natRu });
  }
  return out;
}
