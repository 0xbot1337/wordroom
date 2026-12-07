// Pass 1 over the 3.4 GB English Wiktionary extract (streamed from .gz, never stored uncompressed).
// Keeps a compact record for every entry that can matter for the dictionary and writes:
//   cache/derived/en-compact.jsonl.gz   compact entries (lemmas, form-of and alt-of entries)
//   cache/derived/en-headwords.txt.gz   every English headword (lowercased) — for the pseudo-word check
import { mkdirSync, createWriteStream, existsSync, statSync } from 'node:fs';
import { createGzip } from 'node:zlib';
import { join } from 'node:path';
import { CACHE_DIR } from './sources.js';
import { sourcePath, readLines } from './lib/util.js';
import { loadWordfreq } from './lib/wordfreq.js';
import { loadCefrLists } from './lib/lists.js';
import { loadLegacy } from './lib/legacy.js';

export const DERIVED_DIR = join(CACHE_DIR, 'derived');
export const EN_COMPACT = join(DERIVED_DIR, 'en-compact.jsonl.gz');
export const EN_HEADWORDS = join(DERIVED_DIR, 'en-headwords.txt.gz');
export const EN_CAPITALS = join(DERIVED_DIR, 'en-capitals.txt.gz'); // proper nouns / nationality words (exact case)

const KEEP_TAGS = new Set(['obsolete', 'archaic', 'rare', 'dated', 'dialectal', 'slang', 'vulgar', 'offensive', 'derogatory',
  'ethnic', 'slur', 'informal', 'colloquial', 'formal', 'British', 'US', 'UK', 'Canada', 'Australia', 'Ireland', 'Scotland',
  'India', 'transitive', 'intransitive', 'uncountable', 'countable', 'plural', 'abbreviation', 'initialism', 'acronym',
  'form-of', 'alt-of', 'misspelling', 'nonstandard', 'humorous', 'figuratively', 'euphemistic', 'pejorative', 'historical',
  'Internet', 'jargon', 'proscribed', 'poetic', 'literary', 'no-gloss', 'Commonwealth', 'New-Zealand', 'South-Africa',
  'sexual', 'medicine', 'law', 'nautical', 'military', 'biology', 'chemistry', 'mathematics', 'physics', 'computing',
  'regional', 'childish', 'in-plural', 'singular', 'comparative', 'superlative', 'past', 'participle', 'present',
  'third-person', 'gerund', 'auxiliary', 'modal', 'ergative', 'ditransitive', 'idiomatic', 'error-lua-exec']);

function compact(o) {
  const r = { w: o.word, pos: o.pos };
  const senses = [];
  for (const s of o.senses || []) {
    const g = s.glosses?.length ? s.glosses[s.glosses.length - 1] : '';
    const x = { g };
    const tags = (s.tags || []).filter((t) => KEEP_TAGS.has(t));
    if (s.raw_tags) for (const t of s.raw_tags) if (/^(obsolete|archaic|rare|dated|slang|vulgar|offensive|derogatory)$/i.test(t)) tags.push(t.toLowerCase());
    if (tags.length) x.t = [...new Set(tags)];
    if (s.form_of?.length) x.fo = s.form_of.map((f) => f.word).filter(Boolean);
    if (s.alt_of?.length) x.ao = s.alt_of.map((f) => f.word).filter(Boolean);
    if (s.topics?.length) x.tp = s.topics.slice(0, 4);
    const ex = (s.examples || []).filter((e) => e.type === 'example' && e.text && e.text.length <= 160).map((e) => e.text).slice(0, 3);
    if (ex.length) x.ex = ex;
    if (s.synonyms?.length) x.syn = s.synonyms.map((y) => y.word).filter(Boolean).slice(0, 12);
    if (s.antonyms?.length) x.ant = s.antonyms.map((y) => y.word).filter(Boolean).slice(0, 8);
    if (s.categories?.length) {
      const c = s.categories.map((y) => (typeof y === 'string' ? y : y.name)).filter((n) => /obsolete|archaic|rare|offensive|vulgar|slur|ethnic/i.test(n));
      if (c.length) x.cat = c.slice(0, 3);
    }
    senses.push(x);
  }
  r.s = senses;
  const ipa = [];
  for (const snd of o.sounds || []) {
    if (!snd.ipa) continue;
    const tags = (snd.tags || []).filter((t) => /^(Received-Pronunciation|UK|General-American|US|British|American)$/.test(t));
    ipa.push([snd.ipa, tags]);
  }
  if (ipa.length) r.ipa = ipa.slice(0, 12);
  const forms = (o.forms || []).filter((f) => f.form && !(f.tags || []).some((t) => t === 'table-tags' || t === 'inflection-template' || t === 'canonical' || t === 'romanization'))
    .map((f) => [f.form, (f.tags || [])]);
  if (forms.length) r.f = forms.slice(0, 20);
  const tr = [];
  for (const t of o.translations || []) {
    if (t.lang_code !== 'ru' || !t.word) continue;
    const dis = t._dis1 ? t._dis1.split(' ').map(Number) : null;
    tr.push([t.word, t.sense || '', dis, (t.tags || []).filter((x) => /perfective|imperfective/.test(x))]);
  }
  (o.senses || []).forEach((s, i) => {
    for (const t of s.translations || []) {
      if (t.lang_code !== 'ru' || !t.word) continue;
      tr.push([t.word, t.sense || '', null, (t.tags || []).filter((x) => /perfective|imperfective/.test(x)), i]);
    }
  });
  if (tr.length) r.tr = tr.slice(0, 80);
  const words = (arr, n) => (arr || []).map((x) => x.word).filter(Boolean).slice(0, n);
  if (o.derived?.length) r.der = words(o.derived, 80);
  if (o.related?.length) r.rel = words(o.related, 40);
  if (o.synonyms?.length) r.syn = o.synonyms.filter((x) => x.word).slice(0, 30).map((x) => [x.word, x.source ? 1 : 0, x.sense || '']);
  if (o.antonyms?.length) r.ant = o.antonyms.filter((x) => x.word).slice(0, 15).map((x) => [x.word, x.source ? 1 : 0, x.sense || '']);
  const ety = [];
  for (const t of o.etymology_templates || []) {
    if (!/^(suffix|prefix|af|affix|compound|confix|surf|blend)$/.test(t.name)) continue;
    for (const [k, v] of Object.entries(t.args || {})) if (/^\d+$/.test(k) && k !== '1' && v) ety.push(v);
  }
  if (ety.length) r.ety = ety.slice(0, 8);
  return r;
}

export async function extractEn({ log = console.log, force = false } = {}) {
  if (!force && existsSync(EN_COMPACT) && existsSync(EN_HEADWORDS) && existsSync(EN_CAPITALS) && statSync(EN_COMPACT).size > 1e6) {
    log('  en-compact exists, skipping extraction');
    return;
  }
  mkdirSync(DERIVED_DIR, { recursive: true });
  const freq = loadWordfreq(sourcePath('wordfreq-en'));
  const lists = new Set();
  for (const e of loadCefrLists().all) for (const h of [e.head, ...e.variants]) lists.add(h.toLowerCase());
  for (const w of loadLegacy().words) { lists.add(w.en.toLowerCase()); for (const v of w.variants || []) lists.add(v.toLowerCase()); }

  const out = createGzip({ level: 6 });
  const outFile = createWriteStream(EN_COMPACT + '.tmp');
  out.pipe(outFile);
  const heads = new Set();
  const caps = new Set();
  const POSRE = /^\{"pos": "(name|adj|noun)"/;
  const RE = /"word": "((?:[^"\\]|\\.)*)", "lang": "English", "lang_code": "en"/;
  let n = 0, kept = 0;
  const t0 = Date.now();
  for await (const line of readLines(sourcePath('kaikki-en'))) {
    n++;
    if (n % 200000 === 0) log(`  ${n} lines, kept ${kept}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    const m = RE.exec(line);
    let word;
    if (m) word = JSON.parse(`"${m[1]}"`);
    else { try { word = JSON.parse(line).word; } catch { continue; } }
    if (!word) continue;
    const lw = word.toLowerCase();
    heads.add(lw);
    if (word !== lw && /^[A-Z][a-z]/.test(word)) { const pm = POSRE.exec(line); if (pm && (pm[1] === 'name' || pm[1] === 'adj')) caps.add(word); }
    const inList = lists.has(lw);
    let keep = false;
    if (inList) keep = true;
    else if (word !== lw) keep = false; // capitalised and not in a list: proper noun
    else if (/[0-9_/:;!?@#$%^&*()=+[\]{}<>|\\"]/.test(word)) keep = false;
    else if (/\s/.test(lw)) {
      const toks = lw.split(/\s+/);
      keep = toks.length <= 4 && toks.every((t) => (freq.get(t.replace(/[.,]$/, '')) ?? 0) >= 3.0);
    } else keep = (freq.get(lw) ?? 0) >= 1.8 || (lw.includes('-') && lw.split('-').every((t) => (freq.get(t) ?? 0) >= 3.5));
    if (!keep) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.lang_code !== 'en') continue;
    if (!out.write(JSON.stringify(compact(o)) + '\n')) await new Promise((r) => out.once('drain', r));
    kept++;
  }
  out.end();
  await new Promise((r) => outFile.on('close', r));
  const { renameSync } = await import('node:fs');
  renameSync(EN_COMPACT + '.tmp', EN_COMPACT);
  const hz = createGzip();
  const hf = createWriteStream(EN_HEADWORDS);
  hz.pipe(hf);
  hz.end([...heads].join('\n'));
  const cz = createGzip();
  const cf = createWriteStream(EN_CAPITALS);
  cz.pipe(cf);
  cz.end([...caps].join('\n'));
  await new Promise((r) => cf.on('close', r));
  await new Promise((r) => hf.on('close', r));
  log(`  en-wikt: ${n} entries read, ${kept} kept, ${heads.size} headwords, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

if (process.argv[1]?.endsWith('extract-en.js')) {
  extractEn({ force: process.argv.includes('--force') }).catch((e) => { console.error(e); process.exit(1); });
}
