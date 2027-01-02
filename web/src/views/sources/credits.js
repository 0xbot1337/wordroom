// Static credits for the Sources page (things that are not in manifest.sources) and helpers.
// Dictionary sources come from data/manifest.json; FALLBACK_SOURCES is shown only when the
// manifest cannot be loaded (offline before the first visit), so attribution is never missing.

import manropeLicense from '../../say/OFL.txt?url';

export const DICTIONARY_LICENSE = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ru' };

const LICENSE_URLS = [
  [/^CC BY-SA 4\.0/i, 'https://creativecommons.org/licenses/by-sa/4.0/deed.ru'],
  [/^CC BY-SA 3\.0/i, 'https://creativecommons.org/licenses/by-sa/3.0/deed.ru'],
  [/^CC BY 4\.0/i, 'https://creativecommons.org/licenses/by/4.0/deed.ru'],
  [/^CC BY 2\.0 FR/i, 'https://creativecommons.org/licenses/by/2.0/fr/deed.ru'],
  [/^ODbL/i, 'https://opendatacommons.org/licenses/odbl/1-0/'],
  [/^Apache/i, 'https://www.apache.org/licenses/LICENSE-2.0'],
  [/^MIT/i, 'https://opensource.org/license/mit'],
  [/^BSD-2/i, 'https://opensource.org/license/bsd-2-clause'],
  [/^ISC/i, 'https://opensource.org/license/isc-license-txt'],
  [/^(SIL )?OFL/i, 'https://openfontlicense.org/'],
];

/** URL of a license text for a license name, or null. */
export function licenseUrl(name) {
  const s = String(name ?? '').trim();
  for (const [re, url] of LICENSE_URLS) if (re.test(s)) return url;
  return null;
}

/** Local license files shipped in public/licenses (by source id). */
export const LICENSE_FILES = {
  kokoro: 'licenses/Kokoro-LICENSE.txt',
  cmudict: 'licenses/cmudict-LICENSE.txt',
};

export const FALLBACK_SOURCES = [
  { id: 'wordroom', name: 'Wordroom (оригинальный словарь)', url: 'https://github.com/0xbot1337/wordroom', license: 'CC BY-SA 4.0', usedFor: 'уровни A1–B2, переводы, примеры и материалы исходных 4 058 слов, фразовые глаголы, материалы с картинок' },
  { id: 'wiktionary', name: 'Wiktionary (English edition) via kaikki.org / Wiktextract', url: 'https://kaikki.org/dictionary/English/', license: 'CC BY-SA 4.0 / GFDL', usedFor: 'значения, определения, транскрипция, формы, синонимы, переводы на русский' },
  { id: 'ruwiktionary', name: 'Викисловарь (русская версия) via kaikki.org', url: 'https://kaikki.org/ruwiktionary/', license: 'CC BY-SA 4.0 / GFDL', usedFor: 'русские переводы значений, примеры с переводом' },
  { id: 'wordnet', name: 'Open English WordNet 2025', url: 'https://en-word.net/', license: 'CC BY 4.0', usedFor: 'определения, синонимы, антонимы, однокоренные слова, группы карты слов' },
  { id: 'cefrj', name: 'CEFR-J Wordlist 1.5', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj', license: 'Free for research and commercial use with citation', usedFor: 'уровни A1–B2' },
  { id: 'octanove', name: 'Octanove Vocabulary Profile C1/C2 1.0', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj', license: 'CC BY-SA 4.0', usedFor: 'уровни C1–C2' },
  { id: 'tatoeba', name: 'Tatoeba', url: 'https://tatoeba.org/', license: 'CC BY 2.0 FR', usedFor: 'примеры предложений с переводом' },
  { id: 'cmudict', name: 'CMU Pronouncing Dictionary', url: 'https://github.com/cmusphinx/cmudict', license: 'BSD-2-Clause', usedFor: 'американская транскрипция' },
  { id: 'kokoro', name: 'Kokoro-82M (голоса Heart и Bella)', url: 'https://huggingface.co/hexgrad/Kokoro-82M', license: 'Apache-2.0', usedFor: 'озвучка слов' },
];

export const FONTS = [
  { name: 'Onest', role: 'шрифт интерфейса', url: 'https://github.com/simpals/onest', license: 'SIL OFL 1.1', via: '@fontsource-variable/onest' },
  { name: 'Literata', role: 'шрифт слов и примеров', url: 'https://github.com/googlefonts/literata', license: 'SIL OFL 1.1', via: '@fontsource-variable/literata' },
  { name: 'Manrope', role: 'шрифт оформления «Wordroom 2.0»', url: 'https://github.com/googlefonts/manrope', license: 'SIL OFL 1.1', file: manropeLicense },
];

export const ICONS = { name: 'Lucide', url: 'https://lucide.dev/license', license: 'ISC' };

// The four focus tracks came over from the first Wordroom (spec/legacy-shell.md §3, §14):
// titles and genres as in the old player; the old site did not name their author or license.
export const MUSIC = [
  { file: 'quiet.mp3', title: 'Тихий фокус', genre: 'эмбиент' },
  { file: 'steady.mp3', title: 'Ровный ритм', genre: 'мягкий бит' },
  { file: 'deep.mp3', title: 'Глубокая работа', genre: 'электроника' },
  { file: 'evening.mp3', title: 'Вечерний поток', genre: 'пиано' },
];

export const SOFTWARE = [
  { name: 'Preact и @preact/signals', url: 'https://preactjs.com/', license: 'MIT' },
  { name: 'ts-fsrs (алгоритм интервальных повторений FSRS)', url: 'https://github.com/open-spaced-repetition/ts-fsrs', license: 'MIT' },
  { name: 'Sigma.js и Graphology (карта слов)', url: 'https://www.sigmajs.org/', license: 'MIT' },
  { name: 'OpenUI от Thesys Inc. (цвета, скругления и отступы стиля «Графит»)', url: 'https://github.com/thesysdev/openui', license: 'MIT' },
  { name: 'idb-keyval', url: 'https://github.com/jakearchibald/idb-keyval', license: 'Apache-2.0' },
  { name: 'Vite и Workbox', url: 'https://vite.dev/', license: 'MIT' },
];

/**
 * Pure: «Attribution:» lines from DATA-LICENSES.md, keyed by the section heading (source name).
 * `## Tatoeba` … `- Attribution: …` → { 'Tatoeba': '…' }.
 */
export function parseAttributions(md) {
  const out = {};
  let current = null;
  for (const line of String(md ?? '').split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) { current = h[1]; continue; }
    const a = /^-\s*Attribution:\s*(.+)$/.exec(line);
    if (a && current) out[current] = a[1].trim();
  }
  return out;
}

/** Pure: splits text into [{text}|{url}] parts so bare URLs in attributions become links. */
export function linkify(text) {
  const parts = [];
  const re = /https?:\/\/[^\s),]+[^\s),.]/g;
  let last = 0;
  let m;
  const s = String(text ?? '');
  while ((m = re.exec(s))) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index) });
    parts.push({ url: m[0] });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  return parts;
}
