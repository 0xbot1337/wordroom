// Russian translation candidates: cleaning ru-wikt glosses and en-wikt/WikDict items, scoring them.
import { stripStress } from './util.js';

const SPECIAL = new Set(('комп. техн. тех. мед. юр. фин. шахм. лингв. биол. хим. физ. матем. мат. спорт. воен. мор. авиац. ж.-д. полигр. ' +
  'с.-х. бот. зоол. анат. геол. астр. муз. театр. кино. фото. эл. радио. охотн. жарг. устар. редк. диал. вульг. груб. сленг. арх. ' +
  'ист. поэт. шотл. австрал. инд. ирл. церк. рел. экон. бирж. полит. филос. психол. геогр. архит. текст. метал. горн. страх. ' +
  'карт. прогр. информ. геом. стат. ирон. пренебр. презр. бранн. неодобр. уст. книжн. высок. библ. миф. электр. мех. ' +
  'кул. строит. деревообр. фитопатол. искусств. лог. жд. мат.').split(' '));
const MILD = new Set(['разг.', 'перен.', 'амер.', 'брит.', 'преим.', 'обычно', 'шутл.', 'фам.', 'простореч.', 'неформ.', 'мн.', 'ч.', 'неисч.', 'собир.', 'букв.']);

export function cleanRuGloss(gloss) {
  let g = (gloss || '').trim();
  const labels = [];
  for (;;) {
    const m = g.match(/^\[?([а-яёА-ЯЁ.-]{1,14}\.)\]?[\s,]+/) || g.match(/^\[([^\]]{1,20})\][\s,]*/);
    if (!m) break;
    labels.push(m[1].toLowerCase());
    g = g.slice(m[0].length);
  }
  return { text: g, labels, special: labels.some((l) => SPECIAL.has(l)), mild: labels.some((l) => MILD.has(l)) };
}

function splitTop(s) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if ((ch === ',' || ch === ';') && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

// One candidate string -> normalised display form ('' when unusable).
export function normCand(s) {
  let t = stripStress(String(s || ''))
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') // wiki links
    .replace(/'''?|\{\{[^}]*\}\}/g, '')
    .replace(/\s+/g, ' ').trim();
  t = t.replace(/\((?:[^()]*?)\)/g, (m) => (m.length > 18 ? '' : m)).replace(/\s+/g, ' ').trim(); // drop long parentheticals
  t = t.replace(/^[-–—:,.\s]+|[-–—:,;.!?\s]+$/g, '');
  if (!t || /[a-zA-Z]/.test(t) || !/[а-яё]/i.test(t)) return '';
  if (/^(то же|см\.|также|что-либо|кто-либо)\b/.test(t)) return '';
  if (t.length > 32) return '';
  return t;
}

export function ruGlossCandidates(gloss) {
  const c = cleanRuGloss(gloss);
  if (/^то же,? что/.test(c.text) || /^(форма|мн\. ч\.|прош\. вр\.|причастие)/.test(c.text)) return { cands: [], ...c };
  const cands = splitTop(c.text).map(normCand).filter(Boolean);
  return { cands, ...c };
}

export const ruKey = (s) => stripStress(s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

// Zipf of a Russian candidate (single word or phrase: weakest token minus a small penalty).
export function ruZipf(freqRu, s) {
  const toks = s.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^а-яё-]+/).filter((t) => t.length > 1 || /[яиво]/.test(t));
  if (!toks.length) return 0;
  const z = toks.map((t) => freqRu.get(t) ?? freqRu.get(t.replace(/ё/g, 'е')) ?? 0);
  if (toks.length === 1) return z[0];
  const content = z.filter((_, i) => toks[i].length > 2);
  return Math.min(...(content.length ? content : z)) - 0.4 * (toks.length - 1);
}

const stem = (s) => ruKey(s).replace(/(ся|сь)$/, '').slice(0, Math.max(4, Math.min(6, ruKey(s).length - 2)));
export function similarRu(a, b) {
  const ka = ruKey(a), kb = ruKey(b);
  if (ka === kb) return true;
  if (ka.includes(' ') || kb.includes(' ')) return ka.replace(/\s*\(.*\)/, '') === kb.replace(/\s*\(.*\)/, '');
  return stem(a) === stem(b);
}
