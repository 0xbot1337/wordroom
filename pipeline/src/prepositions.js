// Words whose meaning depends on the preposition (married to / married with). Source: content/prepositions/*.txt,
// output: prepositions.<hash>.json, listed in manifest.files.prepositions.
// `node pipeline/src/prepositions.js check [file…]` only validates; without arguments it publishes.
//
//   # married | adjective | A2 | женатый, замужняя
//   to | be married to sb | быть замужем за кем-то, быть женатым на ком-то | She is married to a doctor. | Она замужем за врачом.
//   with | married with children | в браке и с детьми | He is married with two children. | Он женат, и у него двое детей.
//   ! She is married with a doctor. | She is married to a doctor. | О супруге говорят только с to.
//
// An optional last cell "not: with, for" names prepositions that are surely wrong in that example: the trainer's options.
// A preposition of "-" means the word takes its object directly (marry sb, discuss sth).
import { readFileSync, writeFileSync, readdirSync, existsSync, unlinkSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from './sources.js';
import { sha } from './lib/util.js';

export const PREP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content', 'prepositions');
const POS = new Set(['adjective', 'verb', 'noun', 'phrase']);
const LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const PREPS = new Set(('-,about,above,across,after,against,along,among,around,as,at,before,behind,below,beneath,beside,between,beyond,by,down,'
  + 'during,for,from,in,inside,into,like,near,of,off,on,onto,out,out of,over,past,round,through,to,towards,under,until,up,upon,with,within,without').split(','));
const CYR = /[а-яё]/i;
const has = (text, w) => new RegExp(`(^|[^a-z])${w}($|[^a-z])`, 'i').test(text);
const cells = (line) => line.split('|').map((x) => x.trim());

export function parsePrepositions(text, name = '') {
  const words = [];
  const errors = [];
  let cur = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    const err = (m) => errors.push(`${name}:${i + 1}: ${m}`);
    if (!line || line.startsWith('//')) return;
    if (line.startsWith('#')) {
      const c = cells(line.slice(1));
      const [en, pos, level, ru] = c;
      cur = { en, pos, level, ru, uses: [], mistakes: [] };
      if (c.length !== 4 || !en) err('header must be: # word | part of speech | level | translation');
      if (!POS.has(pos)) err(`unknown part of speech "${pos}"`);
      if (!LEVELS.has(level)) err(`unknown level "${level}"`);
      if (!CYR.test(ru || '')) err('translation must be Russian');
      words.push(cur);
      return;
    }
    if (!cur) { err('line before the first header'); return; }
    if (line.startsWith('!')) {
      const [wrong, right, why] = cells(line.slice(1));
      if (!wrong || !right || wrong === right) err('mistake must be: ! wrong | right | why');
      if (!CYR.test(why || '')) err('the reason must be Russian');
      cur.mistakes.push({ wrong, right, why });
      return;
    }
    const c = cells(line);
    const [prep, form, ru, ex, exRu, notCell] = c;
    if (c.length !== 5 && c.length !== 6) { err(`expected 5 or 6 cells, got ${c.length}`); return; }
    const not = notCell ? notCell.replace(/^not:/, '').split(',').map((x) => x.trim()).filter(Boolean) : [];
    if (notCell && (!notCell.startsWith('not:') || not.length < 2 || not.length > 3)) err('the last cell must be "not: " and two or three wrong prepositions');
    if (not.some((x) => !PREPS.has(x) || x === prep) || new Set(not).size !== not.length) err('bad list of wrong prepositions');
    if (!PREPS.has(prep)) err(`unknown preposition "${prep}"`);
    if (prep !== '-' && !has(form, prep)) err(`"${form}" has no "${prep}"`);
    if (prep !== '-' && !has(ex, prep)) err(`example has no "${prep}": ${ex}`);
    if (!CYR.test(ru) || !CYR.test(exRu)) err('translations must be Russian');
    if (CYR.test(form) || CYR.test(ex)) err('English cell has Cyrillic letters');
    if (!/[.!?]$/.test(ex) || !/[.!?…]$/.test(exRu)) err('examples must be full sentences');
    if (cur.uses.some((u) => u.form === form)) err(`repeated form "${form}"`);
    if (cur.uses.some((u) => u.ex === ex)) err('repeated example');
    cur.uses.push({ prep, form, ru, ex, exRu, ...(not.length ? { not } : {}) });
  });
  for (const w of words) {
    if (w.uses.length < 2 && !w.mistakes.length) errors.push(`${name}: "${w.en}" needs two uses or a typical mistake`);
    if (!w.uses.length) errors.push(`${name}: "${w.en}" has no uses`);
  }
  return { words, errors };
}

const files = () => (existsSync(PREP_DIR) ? readdirSync(PREP_DIR).filter((f) => f.endsWith('.txt')).sort().map((f) => join(PREP_DIR, f)) : []);

export function loadPrepositions(log = console.log) {
  const all = new Map();
  for (const f of files()) {
    const { words, errors } = parsePrepositions(readFileSync(f, 'utf8'), basename(f));
    if (errors.length) throw new Error(`prepositions: ${errors.slice(0, 5).join('; ')}`);
    for (const w of words) {
      const key = `${w.en} ${w.pos}`;
      if (all.has(key)) throw new Error(`prepositions: "${key}" is listed twice`);
      all.set(key, w);
    }
  }
  const words = [...all.values()].sort((a, b) => a.en.localeCompare(b.en) || a.pos.localeCompare(b.pos));
  if (words.length) log(`  prepositions: ${words.length} words, ${words.reduce((n, w) => n + w.uses.length, 0)} uses`);
  return words;
}

export function runPrepositionsStandalone(log = console.log) {
  const path = join(DATA_DIR, 'manifest.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  const words = loadPrepositions(log);
  const body = JSON.stringify({ words });
  const file = `prepositions.${sha(body).slice(0, 10)}.json`;
  if (words.length) { writeFileSync(join(DATA_DIR, file), body); manifest.files.prepositions = file; } else delete manifest.files.prepositions;
  writeFileSync(path, JSON.stringify(manifest));
  for (const f of readdirSync(DATA_DIR)) if (/^prepositions\.\w+\.json$/.test(f) && f !== manifest.files.prepositions) unlinkSync(join(DATA_DIR, f));
}

if (process.argv[1]?.endsWith('prepositions.js')) {
  if (process.argv[2] === 'check') {
    let bad = 0;
    for (const f of process.argv.length > 3 ? process.argv.slice(3) : files()) {
      const { words, errors } = parsePrepositions(readFileSync(f, 'utf8'), basename(f));
      if (errors.length) { bad++; console.log(`✗ ${f}\n   ${errors.slice(0, 60).join('\n   ')}`); } else console.log(`✓ ${f} (${words.length} words, ${words.reduce((n, w) => n + w.uses.length, 0)} uses)`);
    }
    process.exitCode = bad ? 1 : 0;
  } else runPrepositionsStandalone();
}
