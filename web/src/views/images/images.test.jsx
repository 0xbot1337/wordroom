// Render tests for «С картинок» (jsdom): decks by category with progress, a deck page with the
// original photo, corrections, notes, templates and comparisons, and the unknown-deck state.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { configureData } from '../../lib/data.js';
import { route } from '../../lib/router.js';
import Images from './Images.jsx';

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

const IMAGES = {
  decks: [
    { id: 'photo:45', title: '210 пар близких слов', category: 'Синонимы и оттенки', image: 'photo_45.jpg', groups: [0] },
    { id: 'photo:21', title: 'Начало предложений', category: 'Начало предложений', image: 'photo_21.jpg', groups: [] },
  ],
  categories: { synonyms: 'Синонимы и оттенки', starters: 'Начало предложений' },
  entries: [
    { id: 'image:a', en: 'big', ru: 'большой', pos: 'прилагательное', groups: ['photo:45'], tags: ['Синонимы и оттенки'], studyNote: 'Big — разговорное, large — нейтральное.', lexical: {} },
    { id: 'image:b', en: 'large', ru: 'крупный', pos: 'прилагательное', groups: ['photo:45'], tags: ['Синонимы и оттенки'], lexical: {} },
    { id: 'image:c', en: 'I prefer ... to ...', ru: 'я предпочитаю … чем …', pos: 'речевая связка', groups: ['photo:21'], tags: ['Начало предложений'], structure: 'prefer + noun + to + noun', lexical: {} },
  ],
  comparisons: [{ source: '45', kind: 'synonyms', members: ['image:a', 'image:b'] }],
  corrections: { 45: ['Пара big / large различается регистром.'] },
};
const FILES = {
  'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, counts: {}, files: { levels: {}, details: {}, images: 'images.json' } },
  'images.json': IMAGES,
};
const fakeFetch = (url) => {
  const body = FILES[url.replace('http://test.local/data/', '')];
  return Promise.resolve(body
    ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body }
    : { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) });
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (fn()) return; await tick(10); }
  throw new Error(`condition not met: ${fn}`);
}

let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  store.updateSettings({ autoplay: false });
  configureData({ base: 'http://test.local/data/', fetch: fakeFetch });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
const text = () => root.textContent.replace(/\s+/g, ' ');
const byText = (sel, t) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(t));
async function show(props) {
  await act(async () => { render(<Images params={{}} query={{}} {...props} />, root); });
  await until(() => root.querySelector('h1') && !root.querySelector('[aria-busy="true"]'));
}

describe('Images index', () => {
  it('lists decks with category, count, progress and study links', async () => {
    store.updateItem('images', 'image:a', { status: 'known' });
    await show({});
    expect(root.querySelector('h1').textContent).toBe('С картинок');
    expect(text()).toContain('2 подборки');
    expect(text()).toContain('Выучено 1 из 3');
    const deck = byText('.img-deck', '210 пар близких слов');
    expect(deck.textContent).toContain('Синонимы и оттенки');
    expect(deck.textContent).toContain('2 слова и выражения');
    expect(deck.textContent).toContain('Выучено 1 из 2');
    expect(deck.querySelector('a.img-deck__link').getAttribute('href')).toBe('#/images/45');
    expect(byText('.img-deck a', 'Учить').getAttribute('href')).toBe('#/learn?collection=images&scope=photo%3A45');
    expect(byText('.img-deck a', 'Тест').getAttribute('href')).toContain('/practice/quiz?c=images&scope=photo%3A45');
  });

  it('filters by topic with its own study actions', async () => {
    await show({ query: { topic: 'Начало предложений' } });
    expect(root.querySelectorAll('.img-deck')).toHaveLength(1);
    expect(text()).toContain('Тема «Начало предложений»: 1 слово и выражение в 1 подборке');
    expect(byText('.img-topic a', 'Учить новые').getAttribute('href')).toBe('#/learn?collection=images&scope=category%3A%D0%9D%D0%B0%D1%87%D0%B0%D0%BB%D0%BE+%D0%BF%D1%80%D0%B5%D0%B4%D0%BB%D0%BE%D0%B6%D0%B5%D0%BD%D0%B8%D0%B9');
  });
});

describe('Image deck page', () => {
  it('shows the photo, corrections, items with notes and comparisons', async () => {
    store.updateItem('images', 'image:b', { status: 'learning' });
    await show({ params: { deck: '45' } });
    expect(root.querySelector('h1').textContent).toBe('210 пар близких слов');
    const img = root.querySelector('img.img-photo__img');
    expect(img.getAttribute('src')).toBe('photos/photo_45.jpg');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('alt')).toContain('210 пар близких слов');
    expect(root.querySelector('.img-notes').textContent).toContain('Пара big / large различается регистром.');
    expect(text()).toContain('Выучено 0 из 2');
    const rows = root.querySelectorAll('.coll-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Big — разговорное');
    expect(rows[1].textContent).toContain('Учу');

    const tab = byText('[role="tab"]', 'Сравнения');
    expect(tab).toBeTruthy();
    await act(async () => { render(<Images params={{ deck: '45' }} query={{ tab: 'compare' }} />, root); });
    await until(() => root.querySelector('.img-cmp'));
    const row = root.querySelector('.img-cmp__row');
    expect(row.textContent).toContain('big');
    expect(row.textContent).toContain('large');
    expect(text()).toContain('Синонимы');
  });

  it('renders templates with visible gaps and structures', async () => {
    await show({ params: { deck: 'photo:21' } });
    const row = root.querySelector('.coll-row');
    expect(row.querySelectorAll('.tpl-gap')).toHaveLength(2);
    expect(row.textContent).toContain('prefer + noun + to + noun');
    expect(root.querySelector('[role="tab"]')).toBeNull(); // no comparisons in this deck
    expect(root.querySelector('.img-notes')).toBeNull();
  });

  it('says when the deck does not exist', async () => {
    route.value = { ...route.value };
    await show({ params: { deck: '999' } });
    expect(text()).toContain('Такой подборки нет');
  });
});
