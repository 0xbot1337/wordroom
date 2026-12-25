// Render tests (jsdom) for «Упражнения»: the setup panel, starting a run, the «Трудные слова»
// quick start, a full cards run with «Повторить ошибки», the run-time direction and the
// redirect of setup links.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { configureData, clearDataCache } from '../../lib/data.js';
import { clearDetailsCache } from '../../study/details.js';
import { clearPoolCache } from './deck.js';
import { pickOption, selectOptions, selectValue } from '../../../test/select-utils.js';
import Practice from './Practice.jsx';
import PracticeRun from './PracticeRun.jsx';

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
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));

const BASE = 'http://practice-ui.test/data/';
const FILES = {
  'manifest.json': {
    version: 't', levels: ['A1', 'A2'], chunkSize: 200,
    files: { levels: { A1: 'levels/A1.json', A2: 'levels/A2.json' }, details: {}, phrasal: 'phrasal.json' },
  },
  'levels/A1.json': {
    level: 'A1',
    words: [
      { id: 'A1:cat', en: 'cat', ru: 'кошка', pos: 'noun', ex: 'The cat sleeps.', exRu: 'Кошка спит.' },
      { id: 'A1:dog', en: 'dog', ru: 'собака', pos: 'noun', ex: 'The dog barks.', exRu: 'Собака лает.' },
      { id: 'A1:house', en: 'house', ru: 'дом', pos: 'noun', topic: 'Дом' },
    ],
  },
  'levels/A2.json': { level: 'A2', words: [{ id: 'A2:car', en: 'car', ru: 'машина', pos: 'noun' }] },
  'phrasal.json': {
    groups: { particles: { 'p:UP': ['UP', 'Завершение'] }, verbs: { 'v:GIVE': ['GIVE', ''] } },
    entries: [{ id: 'pv-give-up', en: 'give up', ru: 'сдаваться', groups: ['p:UP', 'v:GIVE'] }],
  },
};

let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  store.updateSettings({ autoplay: false, direction: 'en-ru', level: 'A1' });
  clearDataCache();
  clearPoolCache();
  clearDetailsCache();
  configureData({
    base: BASE,
    fetch: async (url) => {
      const path = url.slice(BASE.length);
      if (!(path in FILES)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(FILES[path]) };
    },
  });
  window.history.replaceState(null, '', '#/practice');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

describe('Practice hub', () => {
  it('shows the setup with the learner level and counts what is available', async () => {
    render(<Practice query={{}} />, root);
    expect(root.querySelector('h1').textContent).toBe('Упражнения');
    await until(() => root.querySelector('.practice__avail')?.textContent.includes('доступных'));
    expect(root.querySelector('.practice__avail').textContent).toBe('3 карточки из 3 доступных.');
    const selects = root.querySelectorAll('.select__control');
    expect(selectValue(selects[0])).toBe('words');
    expect(selectValue(selects[1])).toBe('A1');
    expect(await selectOptions(selects[1])).toEqual(['A1-A2', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'all']);
    // every control has a visible label
    for (const sel of selects) expect(root.querySelector(`label[for="${sel.id}"]`)).toBeTruthy();
    for (const group of root.querySelectorAll('.practice__seg [role="radiogroup"]')) {
      expect(document.getElementById(group.getAttribute('aria-labelledby')).textContent).toBeTruthy();
    }
    // topic filter appears because a word has a topic
    expect(byText(root, 'label', 'Тема или тег')).toBeTruthy();
  });

  it('switches mode, scope and collection and starts a run with the choices saved', async () => {
    render(<Practice query={{}} />, root);
    await until(() => root.querySelector('.practice__avail')?.textContent.includes('доступных'));
    byText(root, '[role="radio"]', 'Тест').click();
    await until(() => byText(root, '.field__label', 'Вид теста'));
    await pickOption(root.querySelectorAll('.select__control')[1], 'A1-A2');
    await until(() => root.querySelector('.practice__avail').textContent === '4 вопроса из 4 доступных.');
    byText(root, '.practice__seg [role="radio"]', '10').click();
    byText(root, '[role="radio"]', 'Ввод слова').click();
    await tick(20);
    expect(byText(root, '.field__label', 'Направление')).toBeFalsy(); // typed quiz has no direction
    byText(root, 'button', 'Начать').click();
    expect(window.location.hash).toBe('#/practice/quiz?c=words&scope=A1-A2&list=all&n=10&order=shuffle&type=typed');
    expect(store.settings.value.practice).toMatchObject({ mode: 'quiz', c: 'words', scopes: { words: 'A1-A2' }, n: 10, type: 'typed' });

    // the next visit starts from the saved choices
    render(null, root);
    render(<Practice query={{}} />, root);
    await until(() => root.querySelector('.practice__avail')?.textContent.includes('доступных'));
    expect(byText(root, '[role="radio"][aria-checked="true"]', 'Тест')).toBeTruthy();
    expect(selectValue(root.querySelectorAll('.select__control')[1])).toBe('A1-A2');

    // another collection: its own scopes
    await pickOption(root.querySelectorAll('.select__control')[0], 'phrasal');
    await until(() => root.querySelectorAll('.select__control')[1]?.dataset.value !== 'A1-A2');
    // The scopes of phrasal verbs are loaded after the switch.
    let scopes = [];
    for (let i = 0; i < 50 && !scopes.includes('v:GIVE'); i++) {
      await tick(20);
      scopes = await selectOptions(root.querySelectorAll('.select__control')[1]);
    }
    expect(scopes).toContain('v:GIVE');
    expect(root.querySelector('.field__label').closest('.practice__grid')).toBeTruthy();
    expect(byText(root, 'label', 'Группа')).toBeTruthy();
    await until(() => root.querySelector('.practice__avail').textContent.includes('из 1 доступных'));
  });

  it('prefills from a setup link and explains an empty set', async () => {
    render(<Practice query={{ mode: 'sentences', c: 'words', list: 'favorites' }} />, root);
    await until(() => root.querySelector('.practice__avail')?.textContent.length > 20);
    expect(byText(root, '[role="radio"][aria-checked="true"]', 'Предложения')).toBeTruthy();
    expect(root.querySelector('.practice__avail').textContent).toMatch(/В избранном нет слов/);
    expect(byText(root, 'button', 'Начать').disabled).toBe(true);
  });

  it('«Трудные слова» starts the difficult words in the chosen exercise', async () => {
    render(<Practice query={{}} />, root);
    await until(() => root.querySelector('.practice__avail')?.textContent.includes('доступных'));
    expect(byText(root, 'button', 'Разобрать трудные').disabled).toBe(true);
    store.addReview({ k: 'words:A1:dog', r: 1, t: Date.now(), mode: 'choice', ms: 1000 });
    await until(() => !byText(root, 'button', 'Разобрать трудные').disabled);
    expect(byText(root, '.practice__quick', 'Трудные слова').textContent).toContain('1 слово с ошибками');
    byText(root, 'button', 'Разобрать трудные').click();
    expect(window.location.hash).toMatch(/^#\/practice\/cards\?c=all&scope=all&list=difficult&n=20&order=order/);
  });
});

describe('Practice run', () => {
  it('opens the setup when the link has no size or list', async () => {
    render(<PracticeRun params={{ mode: 'quiz' }} query={{ c: 'phrasal' }} />, root);
    await until(() => window.location.hash.startsWith('#/practice?'));
    expect(window.location.hash).toBe('#/practice?c=phrasal&mode=quiz');
  });

  it('space only flips even with a focused rating, browsing writes no answers', async () => {
    render(<PracticeRun params={{mode:'cards'}} query={{c:'words',scope:'A1',n:'10',order:'order',list:'all'}}/>,root);
    await until(()=>root.querySelector('.ex--card'));
    const key=(key,target=document)=>target.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    key(' ');
    await until(()=>root.querySelector('.ex-rate__btn'));
    const rating=root.querySelector('.ex-rate__btn');
    rating.focus();
    expect(key(' ',rating)).toBe(false);
    await until(()=>!root.querySelector('.ex-rate__btn'));
    expect(store.reviews.value).toHaveLength(0);
    for(let i=0;i<12 && !root.querySelector('.summary');i++){
      key('ArrowRight');
      await tick(20);
    }
    await until(()=>root.querySelector('.summary'));
    expect(root.querySelector('.summary').textContent).not.toContain('%');
    expect(root.querySelector('.summary').textContent).toContain('Слов оценено0');
    expect(store.reviews.value).toHaveLength(0);
    expect(store.getItem('words','A1:cat')).toBeNull();
  });

  it('keeps flashcard self-ratings separate and repeats cards marked again', async () => {
    render(<PracticeRun params={{ mode: 'cards' }} query={{ c: 'words', scope: 'A1', n: '10', order: 'order', list: 'all' }} />, root);
    await until(() => root.querySelector('.ex--card'));
    expect(root.querySelector('h1').textContent).toBe('Карточки');
    const rateCurrent = async (rating) => {
      await until(() => byText(root, 'button', 'Показать перевод'));
      const word = root.querySelector('.ex--card .headword, .ex--card [lang="en"]')?.textContent ?? '';
      byText(root, 'button', 'Показать перевод').click();
      await until(() => root.querySelector(`.ex-rate__btn--${rating}`));
      root.querySelector(`.ex-rate__btn--${rating}`).click();
      await tick(20);
      return word;
    };
    const seen = [];
    seen.push(await rateCurrent(1)); // cat: Снова
    while (!root.querySelector('.summary')) seen.push(await rateCurrent(3));
    expect(seen[0]).toContain('cat');
    // a practice mistake is logged; the never-studied word is not enrolled in the schedule
    expect(store.reviews.value.filter((r) => r.r === 1).map((r) => r.k)).toEqual(['words:A1:cat']);
    expect(store.getItem('words', 'A1:cat')).toBeNull();
    // practice does not count as the daily goal
    expect(store.daily.value.goalMet).toBe(false);

    const repeat = await (async () => { await until(() => byText(root, 'button', 'Повторить слова')); return byText(root, 'button', 'Повторить слова'); })();
    expect(repeat.textContent).toContain('Повторить слова (1)');
    expect(root.querySelector('.summary').textContent).not.toContain('%');
    expect(root.querySelector('.summary').textContent).toContain('Отмечено «Снова»1');
    repeat.click();
    await until(() => root.querySelector('.ex--card'));
    expect(root.querySelector('h1').textContent).toBe('Карточки · повторение');
    expect(root.querySelector('.session__counter').textContent).toBe('0/1');
    await rateCurrent(3);
    await until(() => root.querySelector('.summary'));
    expect(byText(root, 'button', 'Повторить слова')).toBeFalsy();
    byText(root, 'button', 'К упражнениям').click();
    expect(window.location.hash).toBe('#/practice');
  });

  it('uses the run direction without saving it', async () => {
    const stamp = store.settings.value.updatedAt;
    render(<PracticeRun params={{ mode: 'cards' }} query={{ c: 'words', scope: 'A1', n: '10', dir: 'ru-en' }} />, root);
    await until(() => root.querySelector('.ex--card'));
    expect(byText(root, 'button', 'Показать слово')).toBeTruthy();
    // the direction is a player prop: settings stay untouched
    expect(store.settings.value.direction).toBe('en-ru');
    render(null, root);
    expect(store.settings.value.updatedAt).toBe(stamp);
  });

  it('shows an empty state with a way back to the setup', async () => {
    render(<PracticeRun params={{ mode: 'spelling' }} query={{ c: 'all', list: 'difficult', n: '20' }} />, root);
    await until(() => root.querySelector('.empty'));
    expect(root.querySelector('.empty').textContent).toMatch(/Трудных слов пока нет/);
    byText(root, 'button', 'Изменить настройки').click();
    expect(window.location.hash).toBe('#/practice?mode=spelling');
  });
});
