// IPA fallbacks: CMUdict (US, ARPAbet -> IPA) and Britfone (UK).
import { readFileSync } from 'node:fs';

const ARPA = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', EH: 'ɛ', ER: 'ɝ', EY: 'eɪ', IH: 'ɪ', IY: 'i', OW: 'oʊ', OY: 'ɔɪ',
  UH: 'ʊ', UW: 'u', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'dʒ', K: 'k', L: 'l', M: 'm', N: 'n',
  NG: 'ŋ', P: 'p', R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};
const VOWELS = /^(ɑ|æ|ʌ|ɔ|aʊ|aɪ|ɛ|ɝ|ɚ|eɪ|ɪ|i|iː|oʊ|ɔɪ|ʊ|u|uː|ə|əʊ|ɒ|ɜː|ɑː|ɔː|eə|ɪə|ʊə|e|a|ɐ|ɛː|ɪː)$/;
const ONSET2 = new Set(['pl', 'pɹ', 'bl', 'bɹ', 'tɹ', 'dɹ', 'kl', 'kɹ', 'ɡl', 'ɡɹ', 'fl', 'fɹ', 'θɹ', 'ʃɹ', 'sp', 'st', 'sk', 'sl', 'sm', 'sn', 'sw', 'tw', 'kw', 'dw', 'pj', 'bj', 'kj', 'fj', 'mj', 'hj', 'vj', 'r', 'pr', 'br', 'tr', 'dr', 'kr', 'gr', 'fr']);

// phones: array of IPA segments, stress: Map index -> 'ˈ' | 'ˌ' for vowel indices
function place(phones, stress) {
  const out = phones.slice();
  const marks = [];
  for (const [vi, mark] of stress) {
    let j = vi;
    // maximal onset of at most two consonants
    if (j - 1 >= 0 && !VOWELS.test(phones[j - 1])) {
      j--;
      if (j - 1 >= 0 && !VOWELS.test(phones[j - 1]) && ONSET2.has(phones[j - 1] + phones[j])) {
        j--;
        // s + stop + liquid/glide: str, spr, skr, spl, skw, stj (strangler, spring, square)
        if (j - 1 >= 0 && phones[j - 1] === 's' && /^[ptk]$/.test(phones[j])) j--;
      }
    }
    marks.push([j, mark]);
  }
  marks.sort((a, b) => b[0] - a[0]);
  for (const [j, m] of marks) out.splice(j, 0, m);
  return out.join('');
}

export function loadCmudict(path) {
  const map = new Map();
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^([a-z'.-]+)(\(\d\))?\s+(.+?)(\s+#.*)?$/);
    if (!m || m[2]) continue;
    if (map.has(m[1])) continue;
    const ph = [], stress = [];
    let multi = 0;
    for (const p of m[3].trim().split(/\s+/)) {
      const base = p.replace(/\d$/, '');
      const s = p.match(/\d$/)?.[0];
      let ipa = ARPA[base];
      if (!ipa) continue;
      if (base === 'AH' && s === '0') ipa = 'ə';
      if (base === 'ER' && s === '0') ipa = 'ɚ';
      if (s === '1' || s === '2') { stress.push([ph.length, s === '1' ? 'ˈ' : 'ˌ']); multi++; }
      ph.push(ipa);
    }
    const st = ph.filter((x) => VOWELS.test(x)).length <= 1 ? [] : stress;
    map.set(m[1], place(ph, st));
  }
  return map;
}

export function loadBritfone(path) {
  const map = new Map();
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^([^,(]+)(\(\d\))?,\s*(.+)$/);
    if (!m || m[2]) continue;
    const w = m[1].trim().toLowerCase();
    if (map.has(w)) continue;
    const ph = [], stress = [];
    let pending = null;
    for (const tok of m[3].trim().split(/\s+/)) {
      let t = tok;
      if (t.startsWith('ˈ') || t.startsWith('ˌ')) { pending = t[0]; t = t.slice(1); }
      if (!t) continue;
      if (pending && VOWELS.test(t)) { stress.push([ph.length, pending]); pending = null; }
      ph.push(t);
    }
    const st = ph.filter((x) => VOWELS.test(x)).length <= 1 ? [] : stress;
    map.set(w, place(ph, st));
  }
  return map;
}

export function cleanIpa(s) {
  const first = (s || '').split(/\s*(?:~|,|;|\bor\b)\s*(?=[/[])/)[0];
  return first.replace(/^[/[]+|[/\]]+$/g, '').replace(/[/[\]]/g, '').replace(/\./g, '').replace(/‿/g, ' ').trim();
}

/** One plain transcription of a learner's dictionary out of the narrow and doubled ones of Wiktionary:
 *  «pleɪ̯ pɫ̥eɪ̯ ~ pʰɫeɪ̯» → «pleɪ», «ˈsɪti ˈsɪɾi» → «ˈsɪti», «ˈfɹɪjwɛj» → «ˈfɹɪjweɪ». */
export function broadIpa(ipa, word = '') {
  if (!ipa) return ipa;
  let s = ipa.split(/\s*~\s*/)[0].trim();
  if (!/[\s-]/.test(word) && /\s/.test(s)) { const all = s.split(/\s+/); s = all.find((x) => !/[ɾɫʰ\u0325\u032A]/.test(x)) ?? all[0]; }
  s = s.normalize('NFD').replace(/[\u0361\u031F\u0320\u02D4\u032F\u0325\u030A\u032A\u031A\u02B2\u02E0\u02B7]/g, '').normalize('NFC') // tie bars, narrow marks
    .replace(/\(?ʰ\)?/g, '').replace(/ɫ/g, 'l').replace(/ɻ/g, 'ɹ').replace(/ʍ/g, 'w')
    .replace(/t\u0303/g, 'nt').replace(/æ\u0303/g, 'æ').replace(/θɾ/g, 'θɹ')
    .replace(/ɾ/g, /d/i.test(word) && !/t/i.test(word) ? 'd' : 't')
    .replace(/ʉw/g, 'uː').replace(/ʉ/g, 'u').replace(/ɪj(?![aeiouæɑɒɔəɛɜɪʊʌ])/g, 'iː').replace(/ɑj/g, 'aɪ')
    .replace(/eə(?=[mn])/g, 'æ').replace(/eɪŋ/g, /an/i.test(word) ? 'æŋ' : 'ɛŋ') // American vowels before a nasal
    .replace(/ɐ(?=ɪ|ʊ)/g, 'a').replace(/ɑ(?=ɪ)/g, 'a').replace(/ɐ/g, 'ʌ').replace(/ɵ/g, 'ʊ').replace(/ɘ/g, 'ə')
    .replace(/([aeɛɔ])j(?![aeiouæɑɒɔəɛɜɪʊʌ])/g, (_, v) => (v === 'ɛ' ? 'e' : v) + 'ɪ')
    .replace(/([aəo])w(?![aeiouæɑɒɔəɛɜɪʊʌ])/g, '$1ʊ');
  return s;
}
