import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { CACHE_DIR, SOURCE_FILES } from '../sources.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const LEVEL_NAMES = { A1: 'Начальный', A2: 'Элементарный', B1: 'Средний', B2: 'Выше среднего', C1: 'Продвинутый', C2: 'Профессиональный' };
export const POS_CODES = ['noun', 'verb', 'adj', 'adv', 'pron', 'prep', 'conj', 'det', 'num', 'interj', 'phrase', 'phrasal', 'modal', 'particle'];
export const CHUNK_SIZE = 200;

export const RU_POS = {
  'существительное': 'noun', 'глагол': 'verb', 'прилагательное': 'adj', 'наречие': 'adv',
  'местоимение': 'pron', 'предлог': 'prep', 'союз': 'conj', 'определитель': 'det',
  'числительное': 'num', 'междометие': 'interj', 'модальный глагол': 'modal', 'частица': 'particle',
  'фразовый глагол': 'phrasal', 'выражение': 'phrase', 'устойчивое выражение': 'phrase', 'идиома': 'phrase',
};

export const sha = (s) => createHash('sha256').update(s).digest('hex');

// Deterministic PRNG (mulberry32).
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Path to a raw source: pipeline/cache/<file>, else the research scratch copy, else null.
const SCRATCH = process.env.WORDROOM_SCRATCH || 'C:/Users/PC/tools/scratch/dictsrc';
export function sourcePath(id) {
  const s = SOURCE_FILES.find((x) => x.id === id);
  const p = join(CACHE_DIR, s.file);
  if (existsSync(p)) return p;
  if (s.scratch && existsSync(join(SCRATCH, s.scratch))) return join(SCRATCH, s.scratch);
  return null;
}

export async function* readLines(path, { gzip = path.endsWith('.gz') } = {}) {
  let stream = createReadStream(path, { highWaterMark: 1 << 20 });
  if (gzip) stream = stream.pipe(createGunzip({ chunkSize: 1 << 20 }));
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

export const stripStress = (s) => s.normalize('NFD').replace(/\u0301|\u0300/g, '').normalize('NFC');
export const normKey = (s) => s.replace(/[’‘]/g, "'").trim().toLowerCase().replace(/\s+/g, ' ');

// Sentences we do not show to learners unless the headword itself is about the topic.
const SENSITIVE = /\b(kill(s|ed|er|ers|ing)?|murder(s|ed|er|ers|ing)?|guns?|shoot(s|ing)?|shot (him|her|them|me|you|dead)|stab(s|bed|bing)?|suicide|corpses?|bombs?|bombing|rape[sd]?|raping|rapist|strangl\w*|kidnap\w*|hostages?|tortur\w*|sex|sexy|pimps?|hookers?|sluts?|porn\w*|sexual\w*|naked|nude|hang(ed)? (him|her|them)sel(f|ves)|hanged|poison(ed)?|drugs?|cocaine|heroin|marijuana|stoned|drunk(en)?|beer|vodka|whisk(e)?y|booze|cigarettes?|smok(e|es|ed|ing)|massacre|terroris\w*|bloody|slaughter\w*|penis|vagina|condoms?|prostitut\w*|whores?|fuck\w*|shit\w*|bitch\w*|damn(ed)?|hell|nazis?|hitler)\b/i;
const TOPIC_HEAD = /^(alcohol\w*|wine|champagne|whisk(e)?y|beer|vodka|cigarette|tobacco|smok\w*|drug\w*|drunk\w*|kill\w*|murder\w*|gun|weapon|shoot|bomb\w*|war|crime|criminal|prison|police|violen\w*|suicide|naked|nude|rape|torture|stab|strangle|kidnap\w*|hostage|terror\w*|sex\w*|blood\w*|poison\w*|corpse|dead|death|die|hell|damn)$/i;
export function isSensitive(text, headword = '') {
  if (!SENSITIVE.test(text)) return false;
  const h = headword.toLowerCase();
  if (h && (SENSITIVE.test(h) || TOPIC_HEAD.test(h))) return false;
  return true;
}
// Wiki markup left in glosses/examples: [[link|text]], {{template}}, "{[ant|parent}}", "{{nautical (US) ..."
export function cleanMarkup(s) {
  if (!s) return s;
  return String(s).replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\{[{[][^{}]*\}\}/g, ' ')
    .replace(/^\{\{[\w-]+\s*(?:\([^)]*\))?\s*/, '').replace(/<[^>]{1,40}>/g, ' ').replace(/[{}]|\[\[|\]\]/g, '')
    .replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
}
export const mentionsTomMary = (t) => /\b(Tom|Mary|Sami|Layla)('s)?\b/.test(t);

export function tokens(s) { return (s.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || []); }

export function round1(x) { return Math.round(x * 10) / 10; }
