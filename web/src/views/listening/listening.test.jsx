// Listening mode: pure helpers (sources, voice plan, run builder) and jsdom render tests of the
// setup screen and both runners (SessionPlayer path and the local sentence / no-autoplay runner).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { configureData, clearDataCache } from '../../lib/data.js';
import { seededRng } from '../../lib/session.js';
import { adaptWord, makeCollection } from '../../study/adapters.js';
import { clearDetailsCache } from '../../study/details.js';
import * as speech from '../../lib/speech.js';
import {
  progressCandidates, sourceCounts, collectionCandidates, clipFor, sentenceReady, deviceVoiceState, voicePlan,
  voiceHelp, speedOptions, shuffle,
} from './sources.js';
import { buildRun, EmptyRunError } from './build.js';
import Listening, { initialConfig } from './Listening.jsx';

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

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}
const settle = () => tick(60);
const press = (key, target) => (target ?? document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));
function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const ROWS = [
  ['A1:cat', 'cat', 'кошка', 'The cat sleeps on the sofa.', 'Кошка спит на диване.'],
  ['A1:dog', 'dog', 'собака', 'The dog barks at night.', 'Собака лает ночью.'],
  ['A1:house', 'house', 'дом', 'They live in a big house.', 'Они живут в большом доме.'],
  ['A1:car', 'car', 'машина', 'Her car is red.', 'Её машина красная.'],
  ['A1:tree', 'tree', 'дерево', 'A tall tree grows here.', 'Здесь растёт высокое дерево.'],
  ['A1:book', 'book', 'книга', 'This book is good.', 'Эта книга хорошая.'],
].map(([id, en, ru, ex, exRu], i) => ({ id, en, ru, pos: 'noun', ipa: '', rank: i + 1, lsrc: 'wordroom', audio: `h${i}`, ex, exRu }));
const NO_AUDIO = ROWS.map(({ audio, ...r }) => r);

function serve(rows = ROWS) {
  const files = {
    'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, files: { levels: { A1: 'levels/A1.json' }, details: { A1: [] }, audio: 'audio.json' } },
    'levels/A1.json': { level: 'A1', words: rows },
    'audio.json': { voices: {}, byId: {}, byText: {}, sample: null },
  };
  configureData({
    base: 'http://test.local/data/',
    fetch: async (url) => {
      const path = url.replace('http://test.local/data/', '');
      const body = files[path];
      return body
        ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body }
        : { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
    },
  });
}

const item = (c, id, extra = {}) => ({ ...store.defaultItem(c, id), ...extra });
const progressMap = (list) => new Map(list.map((it) => [`${it.c}:${it.id}`, it]));

// ------------------------------------------------------------------ pure helpers
describe('sources', () => {
  const today = '2026-12-08';
  const now = new Date(2026, 11, 8, 15).getTime();
  const items = progressMap([
    item('words', 'A1:cat', { fav: true, firstSeen: today, status: 'learning' }),
    item('words', 'A1:dog', { hard: true, status: 'review', card: { lapses: 1 } }),
    item('words', 'A1:car', { status: 'review', card: { lapses: 7 } }),
    item('words', 'A1:tree', { fav: true, status: 'paused' }),
    item('phrasal', 'pv-give-up', { status: 'review' }),
  ]);
  const reviews = [
    { k: 'phrasal:pv-give-up', r: 3, t: now - 3_600_000 },
    { k: 'words:A1:dog', r: 3, t: now - 86_400_000 }, // yesterday
  ];

  it('collects today, favourite and difficult keys, skipping paused items', () => {
    expect(progressCandidates('today', { items, reviews, today, now })).toEqual(['phrasal:pv-give-up', 'words:A1:cat']);
    expect(progressCandidates('fav', { items, today })).toEqual(['words:A1:cat']);
    expect(progressCandidates('hard', { items, today })).toEqual(['words:A1:dog']); // six lapses without the flag: it was taken off
    expect(sourceCounts({ items, reviews, today, now })).toEqual({ today: 2, fav: 1, hard: 1 });
  });

  it('puts words in progress first for a level, then the next new ones, known last', () => {
    const col = ROWS.map((r) => adaptWord(r, { level: 'A1' }));
    const prog = progressMap([item('words', 'A1:book', { status: 'learning' }), item('words', 'A1:cat', { status: 'known' })]);
    const out = collectionCandidates(col, { items: prog, rng: seededRng(1), count: 2 });
    expect(out[0].id).toBe('A1:book');
    expect(out.at(-1).id).toBe('A1:cat');
    expect(out).toHaveLength(6);
  });

  it('finds clips, sentences and voice states', () => {
    const cat = adaptWord(ROWS[0], { level: 'A1' });
    expect(clipFor(cat, null)).toBe('h0');
    const bare = adaptWord(NO_AUDIO[0], { level: 'A1' });
    expect(clipFor(bare, { byId: {}, byText: { cat: 'zz' } })).toBe('zz');
    expect(sentenceReady(cat, 'sentence')).toBe(true);
    expect(sentenceReady(cat, 'gap')).toBe(true);
    expect(sentenceReady({ ...cat, ex: '', exRu: '' }, 'sentence')).toBe(false);
    expect(deviceVoiceState({ synth: false })).toBe('unsupported');
    expect(deviceVoiceState({ synth: true, voices: [], settled: false })).toBe('loading');
    expect(deviceVoiceState({ synth: true, voices: [], settled: true })).toBe('none');
    expect(deviceVoiceState({ synth: true, voices: [{}] })).toBe('ok');
  });

  it('plans around a missing English voice', () => {
    expect(voicePlan({ kind: 'choose', voice: 'heart', state: 'ok' })).toEqual({ canRun: true, clipsOnly: false, message: null });
    const words = voicePlan({ kind: 'dictation', voice: 'heart', state: 'none' });
    expect(words).toMatchObject({ canRun: true, clipsOnly: true, message: { tone: 'warn' } });
    expect(voicePlan({ kind: 'gap', voice: 'heart', state: 'unsupported' })).toMatchObject({ canRun: false, message: { tone: 'bad' } });
    expect(voicePlan({ kind: 'choose', voice: 'device:x', state: 'none' })).toMatchObject({ canRun: false });
    expect(voiceHelp('Mozilla/5.0 (Windows NT 10.0)')).toContain('Windows');
    expect(voiceHelp('Mozilla/5.0 (Linux; Android 14)')).toContain('Android');
    expect(voiceHelp('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toContain('iPhone');
  });

  it('offers 0.75 / 1 / 1.25 and keeps a custom rate', () => {
    expect(speedOptions(1).map((o) => o.value)).toEqual([0.75, 1, 1.25]);
    expect(speedOptions(1.1).map((o) => o.label)).toEqual(['0,75×', '1×', '1,1×', '1,25×']);
    expect(shuffle([1, 2, 3], seededRng(2)).sort()).toEqual([1, 2, 3]);
  });

  it('sanitises saved choices', () => {
    expect(initialConfig({ kind: 'x', source: 'fav', count: 20 }, 'B1')).toEqual({ kind: 'choose', source: 'fav', level: 'B1', count: 20 });
  });
});

describe('buildRun', () => {
  const col = makeCollection(ROWS.map((r) => adaptWord(r, { level: 'A1' })), { id: 'words' });
  const load = vi.fn(async () => col);

  it('takes level words up to the count and keeps the level as the distractor pool', async () => {
    const run = await buildRun({ kind: 'choose', source: 'level', level: 'A1', count: 4 }, { load, rng: seededRng(3) });
    expect(run.items).toHaveLength(4);
    expect(run.collection.items.length).toBe(6);
    expect(load).toHaveBeenCalledWith('words', { levels: ['A1'] });
  });

  it('explains an empty source', async () => {
    await expect(buildRun({ kind: 'choose', source: 'fav', count: 10 }, { progress: new Map() })).rejects.toBeInstanceOf(EmptyRunError);
    await expect(buildRun({ kind: 'choose', source: 'fav', count: 10 }, { progress: new Map() })).rejects.toThrow(/Избранного пока нет/);
  });

  it('keeps only voiced words when the device cannot speak', async () => {
    const mixed = makeCollection([adaptWord(ROWS[0], { level: 'A1' }), adaptWord(NO_AUDIO[1], { level: 'A1' })], { id: 'words' });
    const run = await buildRun(
      { kind: 'choose', source: 'level', level: 'A1', count: 10, clipsOnly: true },
      { load: async () => mixed, audio: async () => ({ byId: {}, byText: {} }) },
    );
    expect(run.items.map((it) => it.id)).toEqual(['A1:cat']);
    expect(run.short).toBe(true);
  });

  it('resolves progress-based sources and loads their levels for distractors', async () => {
    const prog = progressMap([item('words', 'A1:cat', { fav: true }), item('words', 'A1:dog', { fav: true })]);
    const resolve = vi.fn(async (keys) => new Map(keys.map((k) => [k, col.get(k)])));
    const run = await buildRun({ kind: 'sentence', source: 'fav', count: 10 }, { progress: prog, resolve, load, rng: seededRng(4) });
    expect(run.items.map((it) => it.id).sort()).toEqual(['A1:cat', 'A1:dog']);
    expect(run.collection.items.length).toBe(6);
  });
});

// ------------------------------------------------------------------ render
let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  store.updateSettings({ autoplay: true, direction: 'en-ru', level: 'A1', voice: 'heart', rate: 1 });
  globalThis.localStorage?.removeItem('wr-listening');
  clearDataCache();
  clearDetailsCache();
  serve();
  speech.deviceVoices.value = [];
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  document.body.innerHTML = '';
  delete window.speechSynthesis;
  delete globalThis.SpeechSynthesisUtterance;
});

function withDeviceVoice() {
  window.speechSynthesis = { getVoices: () => [], speak() {}, cancel() {} };
  globalThis.SpeechSynthesisUtterance = function U() {};
  speech.deviceVoices.value = [{ key: 'device:en', name: 'English', lang: 'en-US', local: true }];
}

describe('Listening view', () => {
  it('shows the setup with kinds, sources, count and sound settings', async () => {
    withDeviceVoice();
    render(<Listening />, root);
    await until(() => root.querySelector('h1'));
    expect(root.querySelector('h1').textContent).toBe('Аудирование');
    expect(root.querySelectorAll('input[name="kind"]')).toHaveLength(4);
    expect(root.querySelectorAll('input[name="source"]')).toHaveLength(5);
    // empty progress sources are disabled and say so
    const fav = root.querySelector('input[name="source"][value="fav"]');
    expect(fav.disabled).toBe(true);
    expect(fav.closest('label').textContent).toContain('Пока пусто');
    // speed writes to settings
    byText(root, '[role="radio"]', '1,25×').click();
    expect(store.settings.value.rate).toBe(1.25);
    // autoplay toggle
    root.querySelector('[role="switch"]').click();
    expect(store.settings.value.autoplay).toBe(false);
    expect(root.querySelector('.listening-notice')).toBeNull();
  });

  it('warns when there is no English voice and blocks sentence kinds', async () => {
    render(<Listening />, root);
    await until(() => root.querySelector('.listening-notice'));
    expect(root.querySelector('.listening-notice').textContent).toContain('только слова с нейроголосом');
    root.querySelector('input[name="kind"][value="sentence"]').click();
    await until(() => root.querySelector('.listening-notice--bad'));
    expect(byText(root, 'button', 'Начать').disabled).toBe(true);
  });

  it('runs «Выбрать слово» in SessionPlayer, saves answers, and returns with the missed words', async () => {
    withDeviceVoice();
    render(<Listening />, root);
    await until(() => byText(root, 'button', 'Начать'));
    byText(root, 'button', 'Начать').click();
    await until(() => root.querySelector('.ex--audio-en'));
    expect(root.querySelector('.study-session')).toBeTruthy();
    expect(speech.play).toHaveBeenCalled();

    let missed = null;
    for (let i = 0; i < 12 && !root.querySelector('.summary'); i++) {
      await until(() => root.querySelector('.ex--audio-en, .summary'));
      if (root.querySelector('.summary')) break;
      const opts = [...root.querySelectorAll('.option')];
      // answer the first card wrong, the rest right (the right option is learnt from the feedback)
      if (i === 0) {
        opts[0].click();
        await until(() => root.querySelector('.option--correct'));
        if (root.querySelector('.option--wrong')) missed = root.querySelector('.option--correct .option__text').textContent.trim();
      } else {
        const right = await findRight(opts);
        right.click();
      }
      await until(() => byText(root, 'button', 'Дальше'));
      byText(root, 'button', 'Дальше').click();
      await settle();
    }
    await until(() => root.querySelector('.summary'));
    expect(store.reviews.value.length).toBeGreaterThan(0);
    expect(store.reviews.value.every((r) => r.mode === 'listen')).toBe(true);
    const home = root.querySelector('.summary button.btn--primary, .summary .btn');
    byText(root, '.summary button', 'К ')?.click() ?? home.click();
    await until(() => root.querySelector('.listening-setup'));
    if (missed) {
      expect(root.querySelector('.listening-last').textContent).toContain(missed);
    }
  });

  it('runs «Вписать пропущенное слово» with autoplay off and types the gap', async () => {
    withDeviceVoice();
    store.updateSettings({ autoplay: false });
    render(<Listening />, root);
    await until(() => byText(root, 'button', 'Начать'));
    root.querySelector('input[name="kind"][value="gap"]').click();
    byText(root, '[role="radio"]', '10').click();
    await settle();
    byText(root, 'button', 'Начать').click();
    // autoplay off: nothing plays until the learner asks
    await until(() => root.querySelector('.ex--listen-gap'));
    await settle();
    expect(speech.playSentence).not.toHaveBeenCalled();
    root.querySelector('.ex--listen-gap .ex-listen button').click();
    expect(speech.playSentence).toHaveBeenCalled();
    const sentence = speech.playSentence.mock.calls.at(-1)[0];
    const row = ROWS.find((r) => r.ex === sentence);
    expect(row).toBeTruthy();
    const input = root.querySelector('input.typed__input');
    typeInto(input, row.en);
    await tick(20);
    byText(root, 'button[type="submit"]', 'Проверить').click();
    await until(() => byText(root, 'button', 'Дальше'));
    // the answer is saved when moving on or closing: Esc asks first, then returns to the setup
    press('Escape', document.body);
    await until(() => byText(document.body, '.dialog button', 'Закончить'));
    byText(document.body, '.dialog button', 'Закончить').click();
    await until(() => root.querySelector('.listening-setup'));
    // a right answer on a never-studied word does not enrol it (practice policy)
    const logged = store.reviews.value.filter((r) => r.k === `words:${row.id}`);
    expect(logged).toHaveLength(1);
    expect(logged[0].r).toBeGreaterThan(1);
    expect(store.daily.value.reviewsDone).toBe(0);
    expect(store.getItem('words', row.id)?.card ?? null).toBeNull();
  });
});

/** The right option in an audio→word card: the word the player asked speech.play to say. */
async function findRight(opts) {
  const said = speech.play.mock.calls.at(-1)?.[0]?.text;
  return opts.find((o) => o.textContent.includes(said)) ?? opts[0];
}
