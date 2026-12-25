// Render tests for the study components (jsdom): answer flows, keyboard, retry/hint rules,
// flashcard rating, a full SessionPlayer run with persistence, and closing with confirmation.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { configureData } from '../src/lib/data.js';
import { rate, Rating } from '../src/lib/srs.js';
import { adaptWord, makeCollection } from '../src/study/adapters.js';
import { clearDetailsCache } from '../src/study/details.js';
import { ChoiceExercise } from '../src/study/ChoiceExercise.jsx';
import { TypeExercise } from '../src/study/TypeExercise.jsx';
import { FlashCard } from '../src/study/FlashCard.jsx';
import { IntroCard } from '../src/study/IntroCard.jsx';
import { SentenceExercise } from '../src/study/SentenceExercise.jsx';
import { ListenExercise } from '../src/study/ListenExercise.jsx';
import { SessionPlayer } from '../src/study/SessionPlayer.jsx';
import { WordDetails } from '../src/study/WordDetails.jsx';
import { seededRng } from '../src/lib/session.js';
import { pickOption } from './select-utils.js';

vi.mock('../src/lib/speech.js', async () => {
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
async function until(fn, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}
// Effects (hotkey registration, focus) run after paint: wait for them before pressing keys.
const settle = () => tick(150);
const press = (key, target) => (target ?? document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));

const W = (id, en, ru, pos, extra = {}) => adaptWord({ id, en, ru, pos, ipa: '', lsrc: 'wordroom', details: null, ...extra });
const WORDS = [
  W('A1:cat', 'cat', 'кошка', 'noun', { ex: 'The cat sleeps.', exRu: 'Кошка спит.' }),
  W('A1:dog', 'dog', 'собака', 'noun', { ex: 'The dog barks.', exRu: 'Собака лает.' }),
  W('A1:house', 'house', 'дом', 'noun', { ex: 'A big house.', exRu: 'Большой дом.' }),
  W('A1:car', 'car', 'машина', 'noun', { ex: 'A red car.', exRu: 'Красная машина.' }),
  W('A1:tree', 'tree', 'дерево', 'noun', { ex: 'A tall tree.', exRu: 'Высокое дерево.' }),
  W('A1:book', 'book', 'книга', 'noun', { ex: 'A good book.', exRu: 'Хорошая книга.' }),
];
const CAT = WORDS[0];

let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  store.updateSettings({ autoplay: false, direction: 'en-ru' });
  configureData({ base: 'http://test.local/data/', fetch: async () => ({ ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) }) });
  clearDetailsCache();
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  document.body.innerHTML = '';
});

describe('ChoiceExercise', () => {
  const options = [
    { key: 'words:A1:dog', text: 'собака', correct: false },
    { key: 'words:A1:cat', text: 'кошка', correct: true },
    { key: 'words:A1:car', text: 'машина', correct: false },
    { key: 'words:A1:tree', text: 'дерево', correct: false },
  ];

  it('marks a wrong pick, shows the right answer, then continues', async () => {
    const onAnswer = vi.fn();
    const onNext = vi.fn();
    const onDetails = vi.fn();
    render(<ChoiceExercise item={CAT} details={null} options={options} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} />, root);
    await until(() => root.querySelectorAll('.option').length === 4);
    root.querySelectorAll('.option')[0].click();
    await until(() => root.querySelector('.option--wrong'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: false, value: 'собака' }));
    const opts = root.querySelectorAll('.option');
    expect(opts[0].className).toContain('option--wrong');
    expect(opts[1].className).toContain('option--correct');
    expect(opts[2].className).toContain('option--disabled');
    expect(root.querySelector('[role="status"]').textContent).toContain('Правильно: кошка');
    // a second pick is ignored
    opts[2].click();
    expect(onAnswer).toHaveBeenCalledTimes(1);
    await until(() => document.activeElement?.classList.contains('ex-next__go'));
    byText(root, 'button', 'Подробнее').click();
    expect(onDetails).toHaveBeenCalled();
    press('Enter', document.body);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('answers with keys 1–4', async () => {
    const onAnswer = vi.fn();
    render(<ChoiceExercise item={CAT} details={null} options={options} onAnswer={onAnswer} onNext={() => {}} />, root);
    await until(() => root.querySelectorAll('.option').length === 4);
    await settle();
    press('2', document.body);
    await until(() => root.querySelector('.option--correct'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: true }));
    expect(root.querySelector('[role="status"]').textContent).toContain('Верно');
  });

  it('builds options from a pool without synonyms (ru→en)', async () => {
    const pool = [...WORDS, W('A1:kitty', 'kitty', 'котёнок', 'noun')];
    render(<ChoiceExercise item={CAT} details={{ synonyms: ['kitty'] }} direction="ru-en" pool={pool} rng={seededRng(4)} onAnswer={() => {}} onNext={() => {}} />, root);
    await until(() => root.querySelectorAll('.option').length === 4);
    const texts = [...root.querySelectorAll('.option__text')].map((n) => n.textContent);
    expect(texts).toContain('cat');
    expect(texts).not.toContain('kitty');
    expect(root.querySelector('.ex-card__prompt-ru').textContent).toBe('кошка');
  });

  it('falls back to typing when the pool is too small', async () => {
    render(<ChoiceExercise item={CAT} details={null} pool={[CAT]} onAnswer={() => {}} onNext={() => {}} />, root);
    await until(() => root.querySelector('input'));
    expect(root.querySelector('.ex--type')).not.toBeNull();
  });
});

describe('TypeExercise', () => {
  const item = W('B1:improve', 'improve', 'улучшать', 'verb');
  const input = () => root.querySelector('input.typed__input');
  const check = () => byText(root, 'button[type="submit"]', 'Проверить').click();

  it('gives one more try after a typo and rates it as retried', async () => {
    const onAnswer = vi.fn();
    const onNext = vi.fn();
    render(<TypeExercise item={item} details={null} onAnswer={onAnswer} onNext={onNext} />, root);
    await until(() => input());
    typeInto(input(), 'improove');
    await tick(20);
    check();
    await until(() => root.querySelector('.typed--retry'));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(root.querySelector('.typed__label').textContent).toContain('Почти');
    expect(root.querySelector('.typed__diff .diff--extra')).not.toBeNull();
    typeInto(input(), 'improve');
    await tick(20);
    check();
    await until(() => root.querySelector('.typed--done'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: true, retried: true, hinted: false }));
    byText(root, 'button', 'Дальше').click();
    expect(onNext).toHaveBeenCalled();
  });

  it('does not count another word with the same meaning as a mistake', async () => {
    const onAnswer = vi.fn();
    render(<TypeExercise item={item} details={{ synonyms: ['enhance'] }} pool={[W('B1:better', 'better', 'улучшать', 'verb'), W('B1:grow', 'grow', 'расти', 'verb')]} onAnswer={onAnswer} onNext={() => {}} />, root);
    await until(() => input());
    for (const word of ['enhance', 'better']) {
      typeInto(input(), word);
      await tick(20);
      check();
      await until(() => root.textContent.includes(`${word} близко по смыслу`));
      expect(root.textContent).toContain('первая буква «i», всего букв 7');
    }
    expect(onAnswer).not.toHaveBeenCalled();
    typeInto(input(), 'improve');
    await tick(20);
    check();
    await until(() => root.querySelector('.typed--done'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: true, retried: false, hinted: false }));
  });

  it('counts letter hints', async () => {
    const onAnswer = vi.fn();
    render(<TypeExercise item={item} details={null} onAnswer={onAnswer} onNext={() => {}} />, root);
    await until(() => input());
    byText(root, 'button', 'Подсказка').click();
    await until(() => root.querySelector('.typed__pattern'));
    expect(root.querySelector('.typed__pattern').textContent).toBe('i______');
    typeInto(input(), 'Improve');
    await tick(20);
    check();
    await until(() => root.querySelector('.typed--done'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: true, hinted: true, retried: false }));
  });

  it('reveals the answer on a miss and asks to retype it once', async () => {
    const onAnswer = vi.fn();
    render(<TypeExercise item={item} details={null} onAnswer={onAnswer} onNext={() => {}} />, root);
    await until(() => input());
    typeInto(input(), 'table');
    await tick(20);
    check();
    await until(() => root.querySelector('.typed--reveal'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: false }));
    expect(root.querySelector('[role="status"]').textContent).toContain('Правильно: improve');
    expect(byText(root, 'button', 'Дальше')).toBeUndefined();
    typeInto(input(), 'improv');
    await tick(20);
    byText(root, 'button[type="submit"]', 'Готово').click();
    await until(() => root.querySelector('.typed__mismatch'));
    typeInto(input(), 'improve');
    await tick(20);
    byText(root, 'button[type="submit"]', 'Готово').click();
    await until(() => byText(root, 'button', 'Дальше'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('accepts spelling variants', async () => {
    const onAnswer = vi.fn();
    const colour = W('A2:colour', 'colour', 'цвет', 'noun', { variants: ['color'] });
    render(<TypeExercise item={colour} details={null} onAnswer={onAnswer} onNext={() => {}} />, root);
    await until(() => input());
    typeInto(input(), 'Color');
    await tick(20);
    check();
    await until(() => root.querySelector('.typed--done'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: true }));
  });
});

describe('FlashCard', () => {
  it('flips with Space and rates with 1–4, showing intervals', async () => {
    const onAnswer = vi.fn();
    const onNext = vi.fn();
    render(<FlashCard item={CAT} details={null} onAnswer={onAnswer} onNext={onNext} now={new Date(2026, 11, 7, 9)} />, root);
    await until(() => root.querySelector('.study-card'));
    await settle();
    press('3', document.body); // not flipped yet: ignored
    expect(onAnswer).not.toHaveBeenCalled();
    press(' ', document.body);
    await until(() => root.querySelector('.study-card.is-flipped'));
    const rates = [...root.querySelectorAll('.ex-rate__btn')].map((b) => b.textContent);
    expect(rates[0]).toContain('Снова');
    expect(rates[2]).toContain('Хорошо');
    expect(rates[2]).toContain('3 дня');
    press('3', document.body);
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ rating: 3, correct: true }));
    expect(onNext).toHaveBeenCalled();
  });
});

describe('IntroCard', () => {
  it('«Уже знаю» and «Учить»', async () => {
    const onAnswer = vi.fn();
    const onNext = vi.fn();
    render(<IntroCard item={CAT} details={{ senses: [{ pos: 'noun', def: 'a small furry animal', ru: '', ex: [] }], examples: [], synonyms: ['kitty'] }} onAnswer={onAnswer} onNext={onNext} />, root);
    await until(() => root.querySelector('.ex--intro'));
    expect(root.querySelector('h2.headword').textContent).toBe('cat');
    expect(root.textContent).toContain('a small furry animal');
    expect(root.textContent).toContain('The cat sleeps.');
    expect(root.textContent).toContain('kitty');
    expect(root.textContent).not.toContain(CAT.ru);
    expect(root.textContent).not.toContain('Кошка спит.');
    byText(root, 'button', 'Показать перевод').click();
    await until(() => root.textContent.includes(CAT.ru));
    expect(root.textContent).not.toContain('Кошка спит.');
    byText(root, 'button', 'Показать перевод').click();
    await until(() => root.textContent.includes('Кошка спит.'));
    byText(root, 'button', 'Уже знаю').click();
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ known: true }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('SentenceExercise', () => {
  it('blanks the form used in the sentence and accepts it', async () => {
    const onAnswer = vi.fn();
    const item = W('A2:decide', 'decide', 'решать', 'verb', { ex: 'She decided to stay.', exRu: 'Она решила остаться.' });
    render(<SentenceExercise item={item} details={{ forms: [{ label: 'past', value: 'decided' }], examples: [] }} onAnswer={onAnswer} onNext={() => {}} />, root);
    await until(() => root.querySelector('.ex-gap'));
    expect(root.querySelector('.ex-sentence').textContent).toBe('She  to stay.');
    typeInto(root.querySelector('input'), 'decided');
    await tick(20);
    byText(root, 'button[type="submit"]', 'Проверить').click();
    await until(() => root.querySelector('.ex-gap--filled'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: true }));
    expect(root.textContent).toContain('Она решила остаться.');
  });
});

describe('ListenExercise', () => {
  it('sentence mode: choose the translation of the heard sentence', async () => {
    const onAnswer = vi.fn();
    render(<ListenExercise item={CAT} details={null} pool={WORDS} mode="sentence" rng={seededRng(3)} onAnswer={onAnswer} onNext={() => {}} />, root);
    await until(() => root.querySelectorAll('.option').length === 4);
    const right = byText(root, '.option', 'Кошка спит.');
    right.click();
    await until(() => root.querySelector('.option--correct'));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ correct: true }));
  });
});

describe('SessionPlayer', () => {
  const collection = makeCollection(WORDS, { id: 'words' });

  it('replaces listening for this session without grading the skipped task', async () => {
    render(<SessionPlayer queue={['words:A1:cat','words:A1:dog']} collection={collection} mode="practice" exercise="listening" rng={seededRng(5)} />, root);
    await until(() => root.querySelector('.ex--audio-en'));
    byText(root,'button','Без звука').click();
    await until(() => root.querySelector('.ex--ru-en'));
    expect(store.reviews.value).toHaveLength(0);
    expect(byText(root,'button','Без звука')).toBeFalsy();
    root.querySelector('.option').click();
    await until(() => byText(root,'button','Дальше'));
    byText(root,'button','Дальше').click();
    await until(() => root.querySelector('.ex--ru-en') && !byText(root,'button','Дальше'));
    expect(root.querySelector('.ex--audio-en')).toBeNull();
  });

  it('runs a new word through intro, choice, listening and recall, then shows the summary', async () => {
    const onExit = vi.fn();
    const queue = { reviews: [], fresh: [{ c: 'words', id: 'A1:cat', word: { id: 'A1:cat' } }] };
    render(<SessionPlayer queue={queue} collection={collection} title="Новые слова" mode="learn" onExit={onExit} rng={seededRng(5)} />, root);
    await until(() => root.querySelector('.ex--intro'));
    expect(root.querySelector('h1').textContent).toBe('Новые слова');
    byText(root, 'button', 'Учить').click();
    expect(store.getItem('words', 'A1:cat').status).toBe('learning');

    // recognition: choose the translation
    await until(() => root.querySelector('.ex--choice.ex--en-ru'));
    byText(root, '.option', 'кошка').click();
    await until(() => byText(root, 'button', 'Дальше'));
    byText(root, 'button', 'Дальше').click();

    // listening: choose the written word
    await until(() => root.querySelector('.ex--audio-en'));
    byText(root, '.option', 'cat').click();
    await until(() => byText(root, 'button', 'Дальше'));
    byText(root, 'button', 'Дальше').click();

    // recall: type it
    await until(() => root.querySelector('.ex--type'));
    typeInto(root.querySelector('input'), 'cat');
    await tick(20);
    byText(root, 'button[type="submit"]', 'Проверить').click();
    await until(() => byText(root, 'button', 'Дальше'));
    byText(root, 'button', 'Дальше').click();

    await until(() => root.querySelector('.summary'));
    const text = root.querySelector('.summary').textContent;
    expect(text).toContain('100 %');
    expect(text).toMatch(/Новых слов выучено\s*1/);
    expect(root.querySelector('.session__counter').textContent).toBe('1/1');

    const it = store.getItem('words', 'A1:cat');
    expect(it.status).toBe('review');
    expect(it.card.reps).toBe(1);
    expect(store.reviews.value).toHaveLength(1);
    expect(store.reviews.value[0]).toMatchObject({ k: 'words:A1:cat', r: 3, mode: 'type' });
    expect(store.daily.value).toMatchObject({ newDone: 1, goalMet: true, streak: 1 });

    byText(root, 'button', 'К плану на сегодня').click();
    expect(onExit).toHaveBeenCalledWith(expect.objectContaining({ learned: 1, pct: 100 }));
  });

  it('asks before closing a started session and keeps the answers', async () => {
    const now = new Date(2026, 11, 7, 9);
    const dueCard = { ...rate(null, Rating.Good, new Date(now.getTime() - 10 * 86_400_000), { fuzz: false }).card, due: new Date(now.getTime() - 86_400_000).toISOString() };
    store.updateItem('words', 'A1:dog', { status: 'review', card: dueCard });
    store.updateItem('words', 'A1:house', { status: 'review', card: dueCard });
    const queue = {
      reviews: [
        { c: 'words', id: 'A1:dog', item: store.getItem('words', 'A1:dog') },
        { c: 'words', id: 'A1:house', item: store.getItem('words', 'A1:house') },
      ],
      fresh: [],
    };
    const onExit = vi.fn();
    render(<SessionPlayer queue={queue} collection={collection} title="Повторение" mode="review" exercise="cards" onExit={onExit} rng={seededRng(9)} now={now} />, root);
    await until(() => root.querySelector('.study-card'));
    await settle();
    press(' ', document.body);
    await until(() => root.querySelector('.study-card.is-flipped'));
    press('4', document.body);
    await until(() => store.reviews.value.length === 1);
    expect(store.reviews.value[0]).toMatchObject({ r: 4, mode: 'card' });
    expect(store.daily.value.reviewsDone).toBe(1);

    await until(() => root.querySelector('.study-card:not(.is-flipped)'));
    await settle();
    press('Escape', document.body);
    await until(() => document.querySelector('[role="alertdialog"]'));
    expect(document.querySelector('[role="alertdialog"]').textContent).toContain('Закончить занятие?');
    expect(onExit).not.toHaveBeenCalled();
    byText(document, '[role="alertdialog"] button', 'Закончить').click();
    await until(() => onExit.mock.calls.length === 1);
    expect(onExit.mock.calls[0][0]).toMatchObject({ reviewed: 1 });
    expect(store.daily.value.goalMet).toBe(false);
  });

  it('shows an empty state when nothing is queued', async () => {
    render(<SessionPlayer queue={{ reviews: [], fresh: [] }} collection={collection} onExit={() => {}} />, root);
    await until(() => root.querySelector('.empty'));
    expect(root.textContent).toContain('Здесь пока нечего повторять');
  });

  it('opens the word sheet from «Подробнее»', async () => {
    render(<SessionPlayer queue={['words:A1:cat']} collection={collection} mode="practice" exercise="quiz" onExit={() => {}} rng={seededRng(2)} />, root);
    await until(() => root.querySelector('.ex--choice'));
    byText(root, '.option', 'кошка').click();
    await until(() => byText(root, 'button', 'Подробнее'));
    byText(root, 'button', 'Подробнее').click();
    await until(() => document.querySelector('.word-sheet .wd:not(.wd--loading)'));
    expect(document.querySelector('.word-sheet').textContent).toContain('Мои заметки');
    // the answer is saved when the learner moves on
    expect(store.reviews.value).toHaveLength(0);
    document.querySelector('.word-sheet [data-modal-close]').click();
    await until(() => !document.querySelector('.word-sheet'));
    byText(root, 'button', 'Дальше').click();
    // practice never enrols a new word: a right answer is logged only, no daily review counted
    await until(() => root.querySelector('.summary'));
    expect(store.getItem('words', 'A1:cat')).toBeNull();
    expect(store.reviews.value).toHaveLength(1);
    expect(store.reviews.value[0].r).toBeGreaterThan(1);
    expect(store.daily.value.reviewsDone).toBe(0);
  });
});

describe('WordDetails', () => {
  it('shows the entry and saves notes, lists, favourite and status', async () => {
    const item = W('A1:cat', 'cat', 'кошка; кот', 'noun', { details: {
      ipa: { uk: 'kæt', us: 'kæt' },
      senses: [{ pos: 'noun', def: 'a small animal', ru: 'кошка' }],
      examples: [{ en: 'I have a cat.', ru: 'У меня есть кошка.', src: 'tatoeba', sid: 11, author: 'CK', ruSid: 12, ruAuthor: 'marafon' }],
      synonyms: ['kitty'], forms: { plural: 'cats' }, confusing: 'cat и cut', register: ['informal'],
    } });
    render(<WordDetails item={item} variant="page" />, root);
    await until(() => root.querySelector('.wd-head'));
    expect(root.querySelector('h1').textContent).toBe('cat');
    expect(root.textContent).toContain('a small animal');
    const tatoeba = [...root.querySelectorAll('.wd-src a')].map((a) => a.getAttribute('href'));
    expect(tatoeba).toEqual(['https://tatoeba.org/ru/sentences/show/11', 'https://tatoeba.org/ru/sentences/show/12']);
    expect(root.textContent).toContain('cats');
    expect(root.textContent).toContain('cat и cut');
    expect(root.textContent).toContain('Слово ещё не в повторении.');

    byText(root, 'button', 'В избранное').click();
    expect(store.getItem('words', 'A1:cat').fav).toBe(true);

    await pickOption(root.querySelector('.wd-status .select__control'), 'known');
    expect(store.getStatus('words', 'A1:cat')).toBe('known');

    const assoc = root.querySelector('.wd-notes textarea');
    assoc.value = 'кот в сапогах';
    assoc.dispatchEvent(new Event('input', { bubbles: true }));
    await tick(20);
    byText(root, 'button', 'Сохранить заметки').click();
    expect(store.getItem('words', 'A1:cat').notes.association).toBe('кот в сапогах');

    const listInput = root.querySelector('.wd-list__add input');
    typeInto(listInput, 'puss');
    await tick(20);
    listInput.closest('form').querySelector('button[type="submit"]').click();
    await until(() => store.getItem('words', 'A1:cat').lists.collocations.includes('puss'));
  });
});
