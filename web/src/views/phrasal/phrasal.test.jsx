// Render tests for «Фразовые глаголы» (jsdom): groups by particle / verb, a group page with
// statuses, notes and study links, the «Грамматика» drill, and the unknown-group state.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { configureData } from '../../lib/data.js';
import Phrasal from './Phrasal.jsx';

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

const PHRASAL = {
  groups: {
    particles: { 'p:UP': ['UP', 'Завершение, улучшение, увеличение'], 'p:IN': ['IN', 'Внутрь, участие'] },
    verbs: { 'v:GIVE': ['GIVE', ''], 'v:PICK': ['PICK', ''] },
  },
  entries: [
    { id: 'pv-give-up', en: 'give up', ru: 'сдаваться', pos: 'фразовый глагол', groups: ['p:UP', 'v:GIVE'], example: 'She wants to give up smoking.', exampleRu: 'Она хочет бросить курить.' },
    { id: 'pv-pick-up', en: 'pick up', ru: 'подбирать', pos: 'фразовый глагол', groups: ['p:UP', 'v:PICK'] },
    { id: 'pv-give-in', en: 'give in', ru: 'уступать', pos: 'фразовый глагол', groups: ['p:IN', 'v:GIVE'] },
  ],
  notes: {
    grammar: {
      'give up': ['Разделяемый. Дополнение можно поставить до или после частицы.', 'UP показывает завершение.'],
      'pick up': ['Разделяемый. Местоимение ставится перед частицей.', 'UP: вверх.'],
      'give in': ['Без прямого дополнения в этом значении.', 'IN: уступить давлению.'],
    },
    senses: { give: [['давать', 'Give me the book.', 'Дай мне книгу.']] },
    usage: { 'give up': ['give up smoking', 'give up hope'] },
  },
  lexicon: {},
};
const FILES = {
  'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, counts: {}, files: { levels: {}, details: {}, phrasal: 'phrasal.json' } },
  'phrasal.json': PHRASAL,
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
  await act(async () => { render(<Phrasal params={{}} query={{}} {...props} />, root); });
  await until(() => root.querySelector('h1') && !root.querySelector('[aria-busy="true"]'));
}

describe('Phrasal index', () => {
  it('lists particle groups with meaning and progress, and links study runs', async () => {
    store.updateItem('phrasal', 'pv-give-up', { status: 'known' });
    await show({});
    expect(root.querySelector('h1').textContent).toBe('Фразовые глаголы');
    expect(text()).toContain('3 фразовых глагола');
    expect(text()).toContain('Выучено 1 из 3');
    const up = byText('a.coll-group', 'UP');
    expect(up.getAttribute('href')).toBe('#/phrasal/p%3AUP');
    expect(up.textContent).toContain('Завершение, улучшение, увеличение');
    expect(up.textContent).toContain('Выучено 1 из 2');
    expect(byText('a', 'Учить новые').getAttribute('href')).toBe('#/learn?collection=phrasal&scope=all');
    expect(byText('a', 'Грамматика').getAttribute('href')).toBe('#/phrasal/all?run=grammar');
    expect(byText('a', 'Карточки').getAttribute('href')).toContain('c=phrasal');
  });

  it('groups by main verb', async () => {
    await show({ query: { by: 'verb' } });
    expect(text()).toContain('Группы по главному глаголу');
    expect(byText('a.coll-group', 'GIVE').getAttribute('href')).toBe('#/phrasal/v%3AGIVE');
    expect(byText('a.coll-group', 'GIVE').textContent).toContain('2 фразовых глагола с GIVE');
    expect(byText('a.coll-group', 'UP')).toBeUndefined();
  });
});

describe('Phrasal group page', () => {
  it('shows verbs with status, notes on demand and scoped study links', async () => {
    store.updateItem('phrasal', 'pv-pick-up', { status: 'learning' });
    await show({ params: { group: 'up' } });
    expect(root.querySelector('h1').textContent).toBe('Частица UP');
    expect(text()).toContain('Завершение, улучшение, увеличение');
    expect(text()).toContain('Выучено 0 из 2');
    expect(byText('a', 'Учить новые').getAttribute('href')).toBe('#/learn?collection=phrasal&scope=p%3AUP');
    expect(byText('a', 'Грамматика').getAttribute('href')).toBe('#/phrasal/p%3AUP?run=grammar');
    const rows = root.querySelectorAll('.coll-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('give up');
    expect(rows[0].textContent).toContain('Новое');
    expect(rows[0].textContent).toContain('Разделяемый');
    expect(rows[1].textContent).toContain('Учу');

    const toggle = rows[0].querySelector('[aria-expanded]');
    await act(async () => { toggle.click(); });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const notes = rows[0].querySelector('.ph-notes');
    expect(notes.textContent).toContain('Порядок слов');
    expect(notes.textContent).toContain('give up smoking');
    expect(notes.textContent).toContain('UP показывает завершение.');
    expect(notes.textContent).toContain('She wants to give up smoking.');
  });

  it('filters by status and shows the bare verb senses on verb groups', async () => {
    store.updateItem('phrasal', 'pv-give-in', { status: 'known' });
    await show({ params: { group: 'v:GIVE' } });
    expect(root.querySelector('h1').textContent).toBe('Глагол GIVE');
    expect(text()).toContain('Основные значения GIVE');
    expect(text()).toContain('Give me the book.');
    const learned = byText('.segmented button, [role="radio"], button', 'Выучено');
    await act(async () => { learned.click(); });
    await until(() => root.querySelectorAll('.coll-row').length === 1);
    expect(root.querySelector('.coll-row').textContent).toContain('give in');
  });

  it('says when the group does not exist', async () => {
    await show({ params: { group: 'zzz' } });
    expect(text()).toContain('Такой группы нет');
    expect(byText('a', 'К списку групп').getAttribute('href')).toBe('#/phrasal');
  });
});

describe('Грамматика drill', () => {
  it('asks the four separability choices, explains and sums up', async () => {
    await show({ params: { group: 'p:UP' }, query: { run: 'grammar' } });
    expect(root.querySelector('.grammar-run')).toBeTruthy();
    const labels = ['Разделяемый', 'Неразделяемый', 'Без прямого дополнения', 'Зависит от значения'];
    for (const l of labels) expect(byText('button', l)).toBeTruthy();

    // both UP verbs are separable: answer the first right, the second wrong
    await act(async () => { byText('.grammar-ex button', 'Разделяемый').click(); });
    expect(text()).toContain('Верно');
    expect(root.querySelector('.grammar-ex__explain').textContent).toContain('Порядок слов.');
    await act(async () => { byText('button', 'Дальше').click(); });
    await tick(30);
    await act(async () => { byText('.grammar-ex button', 'Неразделяемый').click(); });
    expect(text()).toContain('Неверно');
    await act(async () => { byText('button', 'Дальше').click(); });
    await until(() => root.querySelector('.grammar-sum'));
    expect(text()).toContain('Верно 1 из 2, 50%');
    expect(root.querySelector('.grammar-sum__list').textContent).toContain('Разделяемый');
    await act(async () => { byText('button', 'Повторить ошибки').click(); });
    await until(() => root.querySelector('.grammar-ex'));
    expect(root.querySelector('.session-bar, [role="progressbar"]')).toBeTruthy();
  });
});
