// Loads the hand-made Wordroom 1 data (pipeline/legacy/*.js are `window.X = {...}` scripts).
import vm from 'node:vm';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGACY_DIR } from '../sources.js';
import { RU_POS, isSensitive, mentionsTomMary } from './util.js';

export function loadLegacy() {
  const window = {};
  const ctx = vm.createContext({ window });
  for (const f of ['vocabulary', 'lexicon', 'phrasal', 'phrase-notes', 'image-materials', 'audio-manifest']) {
    vm.runInContext(readFileSync(join(LEGACY_DIR, f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  return {
    words: window.WORDROOM_WORDS,
    lexicon: window.WORDROOM_LEXICON,
    phrasal: window.WORDROOM_PHRASAL,
    notes: window.WORDROOM_PHRASE_NOTES,
    images: window.WORDROOM_IMAGE_MATERIALS,
    audio: window.WORDROOM_AUDIO,
  };
}

// Re-checked Russian of Wordroom 1 words (v3): LLM results of kind "legacy-ru" put the most common meaning first
// (kid «козлёнок; парень» → «ребёнок; парень»). Requests: src/legacy-ru-requests.js; results are committed.
const RESULTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'agent-data', 'results');
let legacyRuFixes = null;
export function legacyRuFix(id) {
  if (!legacyRuFixes) {
    legacyRuFixes = new Map();
    if (existsSync(RESULTS_DIR)) {
      for (const f of readdirSync(RESULTS_DIR).filter((n) => /^legacy-ru-\d+\.json$/.test(n)).sort()) {
        const res = JSON.parse(readFileSync(join(RESULTS_DIR, f), 'utf8'));
        for (const it of res.items || []) {
          const ru = typeof it.ru === 'string' ? it.ru.replace(/\u0301/g, '').replace(/\s*;\s*/g, '; ').trim() : '';
          if (it.key && ru && /[а-яё]/i.test(ru) && !/[a-z]/i.test(ru)) legacyRuFixes.set(it.key, ru);
        }
      }
    }
  }
  return legacyRuFixes.get(id) ?? null;
}

// The word as the old app showed it (lexicon.editorial is a runtime override merged in app.js), with the v3
// re-checked Russian applied on top.
export function effectiveLegacyWord(w, lexicon) {
  const ed = lexicon[w.id]?.editorial;
  const base = ed ? { ...w, ...ed } : w;
  const ru = legacyRuFix(w.id);
  return ru && ru !== base.ru ? { ...base, ru } : base;
}

export const FORM_LABELS = {
  'Past simple': 'past', 'Past participle': 'pp', '-ing': 'ing', 'He / she / it': 'third',
  'Сравнительная': 'comparative', 'Превосходная': 'superlative', 'Множественное число': 'plural',
};

export function legacyForms(lex) {
  if (!lex?.forms) return undefined;
  const out = {};
  for (const [label, value] of lex.forms) {
    const k = FORM_LABELS[label];
    if (k && value) out[k] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

export function legacyExample(ex) {
  const o = { en: ex.en };
  if (ex.ru) o.ru = ex.ru;
  if (ex.id) {
    o.src = 'tatoeba'; o.sid = ex.id;
    if (ex.author) o.author = ex.author;
    if (ex.ruId) o.ruSid = ex.ruId;
    if (ex.authorRu) o.ruAuthor = ex.authorRu;
  } else o.src = 'wordroom';
  return o;
}

const cleanRel = (s) => s.replace(/_/g, ' ').trim();
export function relList(list, max, self) {
  const seen = new Set([self.toLowerCase()]);
  const out = [];
  for (const raw of list || []) {
    const s = cleanRel(raw);
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k); out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

// Ordered legacy examples for a word: hand-made order kept, sensitive sentences removed.
export function legacyExamples(w, lex) {
  const out = [];
  const seen = new Set();
  const add = (e) => {
    if (!e?.en || seen.has(e.en)) return;
    if (isSensitive(e.en, w.en)) return;
    seen.add(e.en); out.push(e);
  };
  for (const e of lex?.examples || []) add(legacyExample(e));
  if (w.example && !seen.has(w.example)) {
    add(legacyExample({ en: w.example, ru: w.exampleRu, id: w.exampleId, author: w.author, ruId: w.exampleRuId, authorRu: w.authorRu }));
  }
  return out;
}

// One short example for the study card: the hand-picked vocab example when it has a translation,
// else the first clean lexicon example with a translation (avoiding Tom/Mary when possible).
export function pickCardExample(w, examples) {
  const vocabOk = w.example && !isSensitive(w.example, w.en);
  if (vocabOk && w.exampleRu) return { ex: w.example, exRu: w.exampleRu };
  const withRu = examples.filter((e) => e.ru);
  const best = withRu.find((e) => !mentionsTomMary(e.en) && e.en.length <= 90) || withRu.find((e) => e.en.length <= 90) || withRu[0];
  if (best) return { ex: best.en, exRu: best.ru };
  if (vocabOk) return { ex: w.example };
  if (examples[0]) return { ex: examples[0].en };
  return {};
}

export function legacyPos(w) {
  const p = RU_POS[w.pos];
  if (!p) throw new Error(`unknown legacy POS ${w.pos} for ${w.id}`);
  return p;
}
