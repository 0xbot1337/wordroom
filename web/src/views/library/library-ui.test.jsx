// Render tests (jsdom) for the Library, Word and Sources views with a fake data folder.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { configureData } from '../../lib/data.js';
import { clearDetailsCache } from '../../study/details.js';
import { runSearch, entriesFromSearch } from './search.js';
import { __clearEntries } from './entries.js';
import Library from './Library.jsx';
import Word from '../word/Word.jsx';
import Sources from '../sources/Sources.jsx';

vi.mock('../../lib/speech.js', async () => {
  const { signal } = await import('@preact/signals');
  return {
    play: vi.fn(async () => true),
    playSentence: vi.fn(async () => true),
    playSample: vi.fn(async () => true),
    stop: vi.fn(),
    isPlaying: signal(false),
    playingKey: signal(null),
    deviceVoices: signal([]),
    speechAvailable: () => true,
    canHear: () => true,
    hasEnglishDeviceVoice: () => true,
    neuralVoiceOn: () => true,
    initVoices: () => {},
    rankVoices: () => [],
    voiceKey: () => '',
    RATES: [0.75, 1],
    NEURAL_VOICES: ['heart', 'bella'],
  };
});

const MANIFEST = {
  version: 't',
  levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
  counts: { total: 4, listed: 3, estimated: 1 },
  chunkSize: 200,
  files: {
    levels: { A1: 'levels/A1.json', B2: 'levels/B2.json' },
    details: { A1: ['details/A1-0.json'], B2: ['details/B2-0.json'] },
    search: 'search.json',
  },
  sources: [
    { id: 'wiktionary', name: 'Wiktionary (English edition)', url: 'https://kaikki.org/', license: 'CC BY-SA 4.0 / GFDL', usedFor: 'значения' },
    { id: 'kokoro', name: 'Kokoro-82M', url: 'https://huggingface.co/hexgrad/Kokoro-82M', license: 'Apache-2.0', usedFor: 'озвучка слов' },
  ],
};
const SEARCH = {
  fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'],
  rows: [
    ['A1:go', 'go', 'идти; ехать', 'A1', 'verb', 0, 'wordroom'],
    ['A1:good', 'good', 'хороший', 'A1', 'adj', 1, 'wordroom'],
    ['A1:cat', 'cat', 'кошка', 'A1', 'noun', 2, 'wordroom'],
    ['B2:goal', 'goal', 'цель; гол', 'B2', 'noun', 0, 'freq'],
  ],
};
const LEVELS = {
  'levels/A1.json': { level: 'A1', words: [
    { id: 'A1:go', en: 'go', pos: 'verb', ru: 'идти; ехать', ipa: 'ɡoʊ', rank: 30, lsrc: 'wordroom', ex: 'Let us go.', exRu: 'Пойдём.' },
    { id: 'A1:good', en: 'good', pos: 'adj', ru: 'хороший', ipa: 'ɡʊd', rank: 40, lsrc: 'wordroom' },
    { id: 'A1:cat', en: 'cat', pos: 'noun', ru: 'кошка', ipa: 'kæt', rank: 900, lsrc: 'wordroom' },
  ] },
  'levels/B2.json': { level: 'B2', words: [{ id: 'B2:goal', en: 'goal', pos: 'noun', ru: 'цель; гол', ipa: 'ɡoʊl', rank: 1200, lsrc: 'freq' }] },
};
const DETAILS = {
  'details/A1-0.json': { 'A1:go': { senses: [{ pos: 'verb', ru: 'идти', def: 'to move', ex: [] }], synonyms: ['leave'] } },
  'details/B2-0.json': {},
};
const FILES = { 'manifest.json': MANIFEST, 'search.json': SEARCH, ...LEVELS, ...DETAILS };

function fakeFetch(map) {
  return async (url) => {
    const path = String(url).replace('http://test.local/data/', '');
    if (!(path in map)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(map[path]) };
  };
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}
function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));
const submit = async (form) => {
  await tick(30); // let Preact apply the typed values before submitting
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
};
const rowsEn = (root) => [...root.querySelectorAll('.lib-row__en')].map((n) => n.textContent);

let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  store.updateSettings({ autoplay: false, level: 'A1' });
  configureData({ base: 'http://test.local/data/', fetch: fakeFetch(FILES) });
  __clearEntries();
  clearDetailsCache();
  window.location.hash = '#/library';
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  document.body.innerHTML = '';
});

describe('Library', () => {
  it('lists words with level, status, IPA and searches with ranking', async () => {
    render(<Library params={{}} query={{}} />, root);
    await until(() => rowsEn(root).length === 4);
    expect(rowsEn(root)).toEqual(['go', 'good', 'cat', 'goal']);
    expect(root.querySelector('h1').textContent).toBe('Словарь');
    expect(root.querySelector('.lib-count').textContent).toBe('4 слова');
    const goal = byText(root, '.lib-row', 'goal');
    expect(goal.querySelector('.chip--level').textContent).toContain('≈B2');
    expect(goal.querySelector('.lib-status').textContent).toBe('Новое');
    // IPA comes from the learner's level file (A1)
    await until(() => byText(root, '.lib-row', 'good')?.querySelector('.lib-row__ipa'));
    expect(byText(root, '.lib-row', 'good').querySelector('.lib-row__ipa').textContent).toBe('/ɡʊd/');
    expect(goal.querySelector('.lib-row__main').getAttribute('href')).toBe('#/word/B2%3Agoal');

    typeInto(root.querySelector('input[type="search"]'), 'go');
    await until(() => rowsEn(root).length === 3);
    expect(rowsEn(root)).toEqual(['go', 'good', 'goal']);
    await until(() => window.location.hash === '#/library?q=go');

    typeInto(root.querySelector('input[type="search"]'), 'цель');
    await until(() => rowsEn(root).join() === 'goal');
    expect(root.querySelector('.lib-count').textContent).toBe('Найдено: 1 слово');

    typeInto(root.querySelector('input[type="search"]'), 'zzz');
    await until(() => root.querySelector('.empty__title')?.textContent === 'Ничего не нашлось');
    expect(byText(root, 'button', 'Добавить «zzz»')).toBeTruthy();
  });

  it('applies filters from the URL and toggles favourites', async () => {
    render(<Library params={{}} query={{ lv: 'A1', pos: 'noun' }} />, root);
    await until(() => rowsEn(root).join() === 'cat');
    const star = root.querySelector('.lib-fav');
    expect(star.getAttribute('aria-pressed')).toBe('false');
    star.click();
    await until(() => root.querySelector('.lib-fav').getAttribute('aria-pressed') === 'true');
    expect(store.getItem('words', 'A1:cat').fav).toBe(true);
  });

  it('shows the favourites list and its empty state', async () => {
    render(<Library params={{ list: 'favorites' }} query={{}} />, root);
    await until(() => root.querySelector('.empty__title'));
    expect(root.querySelector('.empty__title').textContent).toBe('Избранного пока нет');
    store.updateItem('words', 'B2:goal', { fav: true });
    await until(() => rowsEn(root).join() === 'goal');
    expect(root.querySelector('h1').textContent).toBe('Избранное');
    expect(root.querySelector('.lib-nav__item[aria-current="page"]').textContent).toBe('Избранное');
  });

  it.each([['Учу','learning'],['Повторяю','review'],['Знаю','known'],['Отложено','paused']])('creates a personal card with status %s',async(label,status)=>{
    render(<Library params={{list:'mine'}} query={{}}/>,root);
    await until(()=>root.querySelector('.empty__title'));
    byText(root,'button','Добавить слово').click();
    await until(()=>document.querySelector('.cw-form'));
    const form=document.querySelector('.cw-form');
    const [en,ru]=form.querySelectorAll('input.input');
    typeInto(en,'sundial');
    typeInto(ru,'солнечные часы');
    await tick(10);
    byText(form,'[role=combobox]','Новое').click();
    await until(()=>byText(document,'[role=option]',label));
    byText(document,'[role=option]',label).click();
    await submit(form);
    await until(()=>store.itemsOf('custom').length);
    const [item]=store.itemsOf('custom');
    expect(item.status).toBe(status);
    expect(Boolean(item.card?.due)).toBe(['learning','review'].includes(status));
    expect(store.reviews.value).toHaveLength(0);
  });

  it('adds a custom word with dictionary duplicate detection, then edits and deletes it', async () => {
    render(<Library params={{ list: 'mine' }} query={{}} />, root);
    await until(() => root.querySelector('.empty__title')?.textContent === 'Своих слов пока нет');
    byText(root, 'button', 'Добавить слово').click();
    await until(() => document.querySelector('.cw-form'));
    const dlg = document.querySelector('.dialog');
    const [en, ru] = dlg.querySelectorAll('input.input');
    typeInto(en, 'Go');
    typeInto(ru, 'идти');
    await submit(dlg.querySelector('form'));
    await until(() => document.querySelector('.cw-dup'));
    expect(document.querySelector('.cw-dup').textContent).toContain('Такое слово уже есть в словаре — открыть его?');
    expect(store.itemsOf('custom')).toHaveLength(0);
    byText(document, '.cw-dup button', 'Всё равно добавить своё').click();
    await tick(20);
    await submit(document.querySelector('.dialog form'));
    await until(() => store.itemsOf('custom').length === 1);
    const item = store.itemsOf('custom')[0];
    expect(item).toMatchObject({ en: 'Go', ru: 'идти', pos: 'noun', kind: 'word', status: 'new' });
    expect(item.id).toMatch(/^[0-9a-f-]{36}$/);
    await until(() => rowsEn(root).join() === 'Go');

    // edit via the pencil button
    root.querySelector('.lib-row__actions button[aria-label^="Изменить"]').click();
    await until(() => document.querySelector('.dialog__title')?.textContent === 'Изменить слово');
    const ru2 = document.querySelectorAll('.dialog input.input')[1];
    expect(ru2.value).toBe('идти');
    typeInto(ru2, 'идти; ходить');
    await submit(document.querySelector('.dialog form'));
    await until(() => store.getItem('custom', item.id).ru === 'идти; ходить');

    // a second custom word with the same spelling is refused
    await until(() => !document.querySelector('.dialog'));
    byText(root, 'button', 'Добавить слово').click();
    await until(() => document.querySelector('.cw-form'));
    const [en3, ru3] = document.querySelectorAll('.dialog input.input');
    typeInto(en3, 'go');
    typeInto(ru3, 'идти');
    await submit(document.querySelector('.dialog form'));
    await until(() => document.querySelector('.field__error:not(:empty)'));
    expect(document.querySelector('.field__error:not(:empty)').textContent).toContain('уже есть в «Моих словах»');
    byText(document, '.dialog button', 'Отмена').click();
    await until(() => !document.querySelector('.dialog'));

    // delete with confirmation
    root.querySelector('.lib-row__actions button[aria-label^="Изменить"]').click();
    await until(() => byText(document, '.dialog button', 'Удалить'));
    byText(document, '.dialog button', 'Удалить').click();
    await until(() => document.querySelector('[role="alertdialog"]'));
    byText(document, '[role="alertdialog"] button', 'Удалить').click();
    await until(() => store.itemsOf('custom').length === 0);
  });

  it('narrows typed-forward queries without losing substring matches', () => {
    const entries = entriesFromSearch({ ...SEARCH, rows: [...SEARCH.rows, ['B1:ago', 'ago', 'тому назад', 'B1', 'adv', 0, 'cefrj']] });
    const ctx = {};
    expect(runSearch(entries, { query: 'g', ctx }).results.map((e) => e.en)).toEqual(['go', 'good', 'goal']);
    expect(runSearch(entries, { query: 'go', ctx }).results.map((e) => e.en)).toEqual(['go', 'good', 'goal', 'ago']);
    expect(runSearch(entries, { query: 'goo', ctx }).results.map((e) => e.en)).toEqual(['good']);
    expect(runSearch(entries, { query: 'go', ctx }).results.map((e) => e.en)).toEqual(['go', 'good', 'goal', 'ago']);
  });
});

describe('Word page', () => {
  it('renders the entry with study actions, map link and graph', async () => {
    render(<Word params={{ id: 'A1:go' }} query={{}} />, root);
    await until(() => root.querySelector('h1'));
    expect(root.querySelector('h1').textContent).toBe('go');
    expect(byText(root, 'button', 'Учить это слово')).toBeTruthy();
    expect(byText(root, 'a', 'Показать на карте').getAttribute('href')).toBe('#/map/A1%3Ago');
    expect(root.querySelector('.word-graph .local-graph').getAttribute('aria-label')).toContain('Связи слова');
    expect(root.querySelector('[aria-label^="Прослушать"]')).toBeTruthy();

    byText(root, 'button', 'Добавить в повторение').click();
    await until(() => store.getItem('words', 'A1:go')?.status === 'review');
    expect(store.getItem('words', 'A1:go').card).toBeTruthy();
    await until(() => byText(root, '.word-scheduled', 'Слово в повторении'));
    expect(byText(root, 'button', 'Учить это слово')).toBeFalsy();
  });

  it('starts a one-word learning session in place', async () => {
    render(<Word params={{ id: 'A1:go' }} query={{}} />, root);
    await until(() => byText(root, 'button', 'Учить это слово'));
    byText(root, 'button', 'Учить это слово').click();
    await until(() => byText(root, 'button', 'Уже знаю'));
    byText(root, 'button', 'Уже знаю').click();
    await until(() => store.getItem('words', 'A1:go')?.status === 'known');
  });

  it('sheet variant has no page wrapper', async () => {
    render(<Word params={{ id: 'A1:go' }} variant="sheet" />, root);
    await until(() => root.querySelector('.wd'));
    expect(root.querySelector('.page')).toBeNull();
    expect(root.querySelector('h1')).toBeNull();
  });
});

describe('Sources', () => {
  it('lists manifest sources with licenses and the CC BY-SA statement', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, headers: { get: () => 'text/markdown' }, text: async () => '## Kokoro-82M\n\n- Attribution: Kokoro-82M by hexgrad, see https://huggingface.co/hexgrad.\n' });
    try {
      render(<Sources />, root);
      await until(() => byText(root, '.src-card', 'Kokoro-82M'));
      expect(root.textContent).toContain('CC BY-SA 4.0');
      expect(byText(root, '.src-card', 'Wiktionary').textContent).toContain('CC BY-SA 4.0 / GFDL');
      await until(() => byText(root, '.src-card__attr', 'hexgrad'));
      expect(byText(root, '.src-card', 'Kokoro-82M').querySelector('.src-file').getAttribute('href')).toContain('licenses/Kokoro-LICENSE.txt');
      for (const t of ['Tatoeba', 'Onest', 'Literata', 'Lucide', 'ISC', 'SIL OFL 1.1', 'Тихий фокус', 'Heart и Bella']) expect(root.textContent).toContain(t);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('falls back to the built-in list when the manifest is unavailable', async () => {
    configureData({ base: 'http://test.local/data/', fetch: fakeFetch({}) });
    render(<Sources />, root);
    await until(() => root.querySelectorAll('.src-card').length > 5);
    expect(root.textContent).toContain('Не удалось загрузить актуальный список');
    expect(byText(root, '.src-card', 'Tatoeba')).toBeTruthy();
  });
});
