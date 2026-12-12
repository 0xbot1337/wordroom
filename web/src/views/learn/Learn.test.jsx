// Render tests for «Учить» / «Повторение» (jsdom): the queue reaches SessionPlayer, empty
// states, scoped titles, and «Ещё 5 минут» from the summary continues with new words.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { configureData } from '../../lib/data.js';
import { dayKey } from '../../lib/date.js';
import Learn, { sessionTitle } from './Learn.jsx';
import { parseLearnQuery } from './plan.js';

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

const TODAY = dayKey();
const EN = ['cat', 'dog', 'house', 'car', 'tree', 'book', 'sun', 'milk', 'bread', 'chair', 'table', 'water', 'fish', 'bird'];
const RU = ['кошка', 'собака', 'дом', 'машина', 'дерево', 'книга', 'солнце', 'молоко', 'хлеб', 'стул', 'стол', 'вода', 'рыба', 'птица'];
const A1 = EN.map((en, i) => ({ id: `A1:${en}`, en, ru: RU[i], pos: 'noun', ipa: '', lsrc: 'wordroom' }));
const FILES = {
  'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, counts: { A1: A1.length }, files: { levels: { A1: 'levels/A1.json' }, details: {}, phrasal: 'phrasal.json' } },
  'levels/A1.json': { level: 'A1', words: A1 },
  'phrasal.json': {
    groups: { particles: { 'p:UP': ['UP', ''] }, verbs: {} },
    entries: [
      { id: 'pv-give-up', en: 'give up', ru: 'сдаваться', groups: ['p:UP'] },
      { id: 'pv-pick-up', en: 'pick up', ru: 'подбирать', groups: ['p:UP'] },
    ],
    notes: {}, lexicon: {},
  },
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
const byText = (sel, t) => [...document.querySelectorAll(sel)].find((el) => el.textContent.includes(t));

let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  store.updateSettings({ autoplay: false, dailyNew: 2, level: 'A1' });
  configureData({ base: 'http://test.local/data/', fetch: fakeFetch });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
const text = () => root.textContent.replace(/\s+/g, ' ');
const show = (name, query = {}) => act(() => { render(<Learn route={{ name }} query={query} />, root); });

describe('Learn / Review', () => {
  it('titles sessions by route and scope', () => {
    expect(sessionTitle(false, parseLearnQuery({}))).toBe('Занятие дня');
    expect(sessionTitle(true, parseLearnQuery({}))).toBe('Повторение');
    expect(sessionTitle(false, parseLearnQuery({ level: 'B1', n: '20' }))).toBe('Новые слова: B1');
    expect(sessionTitle(false, parseLearnQuery({ collection: 'phrasal', scope: 'p:UP' }))).toBe('Фразовые глаголы');
    expect(sessionTitle(true, parseLearnQuery({ collection: 'images' }))).toBe('Повторение: с картинок');
  });

  it('runs the daily session: the first new word is introduced', async () => {
    await show('learn');
    await until(() => text().includes('Уже знаю'));
    expect(root.querySelector('h1').textContent).toBe('Занятие дня');
    expect(text()).toContain('cat');
    expect(root.querySelector('.session__counter').textContent).toBe('0/8'); // 2 new words × 4 steps
  });

  it('review with nothing due shows an empty state with a way to learn new words', async () => {
    await show('review');
    await until(() => text().includes('Повторять пока нечего'));
    expect(byText('button', 'Учить новые слова')).toBeTruthy();
    expect(byText('button', 'К плану на сегодня')).toBeTruthy();
  });

  it('daily plan done: offers «Ещё 5 минут»', async () => {
    store.updateDaily({ ...store.defaultDaily(TODAY), newDone: 2, goalMet: true });
    await show('learn');
    await until(() => text().includes('План на сегодня выполнен'));
    expect(byText('button', 'Ещё 5 минут')).toBeTruthy();
  });

  it('scoped phrasal session takes words of the group', async () => {
    await show('learn', { collection: 'phrasal', scope: 'p:UP' });
    await until(() => text().includes('Уже знаю'));
    expect(text()).toContain('give up');
    expect(root.querySelector('.session__counter').textContent).toBe('0/8');
  });

  it('«Уже знаю» on every word finishes; «Ещё 5 минут» continues with the next words', async () => {
    await show('learn');
    for (let i = 0; i < 2; i++) {
      await until(() => byText('button', 'Уже знаю'));
      await tick(60);
      await act(() => byText('button', 'Уже знаю').click());
      await tick(20);
    }
    await until(() => text().includes('Чтение'));
    await act(()=>byText('button','Закончить').click());
    await until(() => byText('button', 'Ещё 5 минут'));
    expect(store.getItem('words', 'A1:cat').status).toBe('known');
    await act(() => byText('button', 'Ещё 5 минут').click());
    await until(() => text().includes('Уже знаю') && text().includes('house'));
    expect(root.querySelector('.session__counter').textContent).toBe('0/8'); // 2 new words × 4 steps (dailyNew: 2)
  });
});
