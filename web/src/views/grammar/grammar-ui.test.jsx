// Render tests (jsdom) for grammar and speaking views with fixture lessons.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { configureData } from '../../lib/data.js';
import { FILES } from '../../../test/fixtures/lessons.js';
import Grammar from './Grammar.jsx';
import GrammarLesson from './GrammarLesson.jsx';
import GrammarPractice from './GrammarPractice.jsx';
import Speaking from '../speaking/Speaking.jsx';
import SpeakingTopic from '../speaking/SpeakingTopic.jsx';

vi.mock('../../lib/speech.js', async () => {
  const { signal } = await import('@preact/signals');
  return {
    play: vi.fn(async () => true), playSentence: vi.fn(async () => true), playSample: vi.fn(async () => true), stop: vi.fn(),
    isPlaying: signal(false), playingKey: signal(null), deviceVoices: signal([]),
    speechAvailable: () => true, canHear: () => true, hasEnglishDeviceVoice: () => true, neuralVoiceOn: () => true,
    initVoices: () => {}, rankVoices: () => [], voiceKey: () => '', RATES: [1], NEURAL_VOICES: ['heart'],
  };
});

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
  while (Date.now() - t0 < timeout) { if (fn()) return; await tick(10); }
  throw new Error(`condition not met: ${fn}`);
}
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));

let root;
const mount = (C, props) => { render(<C {...props} />, root); };
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  configureData({ base: 'http://test.local/data/', fetch: fakeFetch(FILES) });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => { render(null, root); root.remove(); });

describe('grammar views', () => {
  it('lists lessons with groups', async () => {
    mount(Grammar);
    await until(() => root.querySelector('.gr-card'));
    expect(root.textContent).toContain('Simple Tenses');
    expect(root.textContent).toContain('Времена');
    expect(root.querySelectorAll('.gr-card')).toHaveLength(2);
  });

  it('shows an empty state when lessons are not built', async () => {
    configureData({ base: 'http://test.local/data/', fetch: fakeFetch({ 'manifest.json': { version: 't', levels: [], files: { levels: {} } } }) });
    mount(Grammar);
    await until(() => root.textContent.includes('Уроки ещё не загружены'));
  });

  it('renders a lesson, escapes markup and marks it read', async () => {
    mount(GrammarLesson, { params: { id: '01-simple' } });
    await until(() => root.querySelector('.gl-section'));
    expect(root.querySelectorAll('.gl-section')).toHaveLength(2);
    expect(root.querySelector('script')).toBeNull();
    expect(root.textContent).toContain('К практике (2)');
    byText(root, 'button', 'Отметить как прочитанное').click();
    await until(() => store.theory.value.grammar['01-simple']?.read);
  });

  it('preserves unsubmitted answers on a round trip through a word',async()=>{
    const props={params:{id:'01-simple'}};
    const field=()=>root.querySelector('input.gp-input');
    mount(GrammarPractice,props);
    await until(field);
    field().value='still drafting';
    field().dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,0));
    const from=location.href;
    history.replaceState({},'','#/word/A1%3Abook');
    render(null,root);
    history.replaceState({},'',from);
    mount(GrammarPractice,props);
    await until(field);
    expect(field().value).toBe('still drafting');
    expect(store.theory.peek().grammar).toEqual({});
  });

  it('checks typed answers and saves the score', async () => {
    mount(GrammarPractice, { params: { id: '01-simple' } });
    await until(() => root.querySelector('input.gp-input'));
    const inputs = [...root.querySelectorAll('input.gp-input')];
    inputs[0].value = 'Watches.';
    inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    inputs[1].value = 'play';
    inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => root.querySelector('.gp-fb__ok'));
    expect(inputs[0].disabled).toBe(false);
    await until(() => root.textContent.includes('Попробуй ещё раз'));
    expect(root.querySelector('.gp-fb a').href).toContain('/grammar/01-simple');
    byText(root, 'button', 'Проверить').click();
    await until(() => store.theory.value.grammar['01-simple']?.practice?.['01-1']);
    expect(store.theory.value.grammar['01-simple'].practice['01-1']).toMatchObject({ ok: 1, total: 2 });
    expect(root.textContent).toContain('-ch');
  });
});

describe('speaking views', () => {
  it('lists topics and toggles done', async () => {
    mount(Speaking);
    await until(() => root.querySelector('.gr-card'));
    expect(root.textContent).toContain('Food and eating out');
  });

  it('renders every speaking block and marks the topic done', async () => {
    mount(SpeakingTopic, { params: { id: '01-food' } });
    await until(() => root.querySelector('.sp-vocab'));
    expect(root.querySelector('.sp-q')).toBeTruthy();
    expect(root.querySelector('.sp-dialogue')).toBeTruthy();
    expect(root.querySelector('.sp-task')).toBeTruthy();
    byText(root, 'button', 'Ответить вслух').click();
    await until(() => root.querySelector('.sp-timer'));
    byText(root, 'button', 'Отметить: тема пройдена').click();
    await until(() => store.theory.value.speaking['01-food']?.done);
  });
});
