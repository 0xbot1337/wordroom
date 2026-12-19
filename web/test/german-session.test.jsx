import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { Sheet, Dialog } from '../src/components/index.js';
import * as store from '../src/lib/store.js';
import { createStorage } from '../src/lib/storage.js';
import { loadWords, label } from '../src/views/german/lex.js';
import { placementQuestion } from '../src/views/german/placement.js';
import { hasSavedGermanSession, Session } from '../src/views/german/Session.jsx';

let words, byId, root;
const mount = (mode, ids, extra = {}) => act(() => render(
  <Session mode={mode} words={words} selection={ids?.map(id => byId.get(id))} finish={() => {}} {...extra} />, root));
const unmount = () => act(() => render(null, root));
const key = (key, el = document.body) => act(() => el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })));
const find = text => [...root.querySelectorAll('button')].find(el => el.textContent.includes(text));
const click = text => act(() => find(text).click());
const type = value => act(() => {
  const input = root.querySelector('input');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const options = () => [...root.querySelectorAll('.de-opt span')].map(el => el.textContent);
const record = id => store.german.peek().get(id);
const account = id => ({ user: { id } });

beforeAll(async () => {
  words = await loadWords();
  byId = new Map(words.map(w => [w.id, w]));
});
beforeEach(async () => {
  root = document.createElement('div');
  document.body.append(root);
  localStorage.clear();
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
});
afterEach(async () => {
  unmount();
  root.remove();
  await store.flush();
  vi.restoreAllMocks();
});

it('ignores keys behind sheets, language dialogs and the real folder picker, then resumes once', () => {
  const overlay = document.createElement('div');
  document.body.append(overlay);
  mount('translate', ['Haus:noun','Brot:noun']);
  const before = options();
  expect(before).toHaveLength(4);
  for (const layer of [<Sheet open title="Ещё"><a href="#/de">Слова</a></Sheet>, <Dialog open title="Язык"><button>Deutsch</button></Dialog>]) {
    act(() => render(layer, overlay));
    const panel = document.querySelector('[role=dialog]');
    for (const k of ['1','2','3','4','Enter']) key(k, panel);
    expect(record('Haus:noun')).toBeUndefined();
    expect(options()).toEqual(before);
    act(() => render(null, overlay));
  }
  overlay.remove();
  key(String(before.indexOf('дом') + 1));
  expect(record('Haus:noun').tries).toBe(1);
  click('В подборку');
  const dialog = document.querySelector('[role=dialog]');
  for (const k of ['Enter','1','2','3','4']) key(k, dialog);
  expect(find('Дальше')).toBeTruthy();
  expect(record('Haus:noun').tries).toBe(1);
  act(() => dialog.querySelector('[data-modal-close]').click());
  key('Enter');
  expect(root.querySelector('h2').textContent).toBe('das Brot');
});

it('retains existing totals and separates recognition, recall and form without rescheduling meaning for article mistakes', async () => {
  const id = 'Haus:noun';
  const card = { due: '2021-01-02T00:00:00.000Z', reps: 3 };
  store.updateGerman(id, { card, status: 'review', saved: true, tries: 7, right: 6 });
  mount('article', [id]);
  click('der');
  expect(record(id)).toMatchObject({ card, status: 'review', saved: true, tries: 8, right: 6, channels: { form: { right: 0, tries: 1 } } });
  expect(root.textContent).toContain('Грамматическая форма — 0 из 1');
  expect(root.textContent).toContain('Понимание — нет попыток');
  click('Дальше');
  mount('spell', [id]);
  for (const bad of ['', 'дом', 'das Haus']) {
    type(bad);
    click('Проверить');
    expect(root.querySelector('[role=alert]')).toBeTruthy();
    expect(record(id).tries).toBe(8);
  }
  type('Haus');
  click('Проверить');
  click('Дальше');
  mount('translate', [id]);
  click('дом');
  await store.flush();
  await act(async () => store.load());
  expect(record(id)).toMatchObject({
    tries: 10, right: 8, channels: { recognition: { right: 1 }, recall: { right: 1 }, form: { right: 0 } },
  });
  expect(record(id).card.reps).toBe(4);
  expect(store.reviews.peek()).toEqual([]);
});

it('resumes introduction, order and feedback for the right profile without applying a daily rating twice', async () => {
  await store.switchProfile(account(17));
  store.updateSettings({ deLevel: 'A1', deCount: 2 });
  mount('daily');
  click('Уже знаю');
  expect(hasSavedGermanSession()).toBe(true);
  expect(hasSavedGermanSession('daily','A2')).toBe(false);
  expect(hasSavedGermanSession('spell')).toBe(false);
  unmount();
  mount('daily');
  expect(root.textContent).toContain('Знакомство 2 из 2');
  click('Перейти к практике');
  const before = options();
  expect(before).toContain('я');
  unmount();
  mount('daily');
  expect(options()).toEqual(before);
  click('. я');
  const rated = record('ich:pron');
  expect(rated).toMatchObject({ tries: 1, right: 1, card: { reps: 1 } });
  await act(async () => store.switchProfile(account(22)));
  expect(root.textContent).toContain('Знакомство 1 из');
  expect(record('ich:pron')).toBeUndefined();
  expect(find('Дальше')).toBeUndefined();
  unmount();
  await store.switchProfile(null);
  expect(hasSavedGermanSession()).toBe(false);
  await store.switchProfile(account(17));
  mount('daily');
  expect(root.textContent).toContain('Верно');
  key('2');
  expect(record('ich:pron')).toEqual(rated);
  click('Дальше');
  expect(root.textContent).toContain('Верно 1 из 1');
  expect(hasSavedGermanSession()).toBe(false);
});

it('restores typed answers, rejects corrupted storage, and keeps folders separate from drills', () => {
  mount('spell');
  type('Anf');
  unmount();
  mount('spell');
  expect(root.querySelector('input').value).toBe('Anf');
  unmount();
  localStorage.setItem(localStorage.key(0), '{invalid');
  expect(hasSavedGermanSession('spell')).toBe(false);
  mount('spell', ['kennen:verb']);
  expect(root.textContent).toContain('знать человека');
  expect(hasSavedGermanSession('spell')).toBe(false);
  click('Не знаю');
  expect(record('kennen:verb')).toMatchObject({ tries: 1, right: 0 });
  expect(record('kennen:verb').card).toBeUndefined();
});

it('uses written recall instead of mixing unfamiliar and seen options', () => {
  store.updateGerman('Haus:noun', { status: 'known' });
  mount('reverse', ['Haus:noun']);
  expect(root.querySelector('input')).toBeTruthy();
  expect(options()).toEqual([]);
  type('Haus');
  click('Проверить');
  expect(record('Haus:noun')).toMatchObject({ status: 'known', channels: { recall: { right: 1 } } });
});

it('offers a new boundary check, reuses no placement item and only applies a level on explicit selection', () => {
  const finish = vi.fn();
  const labels = new Map(words.map(w => [label(w), w]));
  const used = new Set();
  mount('test', undefined, { finish });
  function answer() {
    const w = labels.get(root.querySelector('h2').textContent);
    expect(used.has(w.id)).toBe(false);
    used.add(w.id);
    const q = placementQuestion(w);
    expect(root.textContent).toContain(q.example);
    if (w.level === 'C2') click('Не знаю');
    else key(String(options().indexOf(q.answers[0]) + 1));
    click('Дальше');
  }
  for (let i = 0; i < 30; i++) answer();
  expect(root.textContent).toContain('B2–C1');
  expect(root.textContent).toContain('C2 — 0 из 5');
  click('Уточнить результат');
  answer();
  unmount();
  mount('test', undefined, { finish });
  for (let i = 0; i < 9; i++) answer();
  expect(find('Уточнить результат')).toBeUndefined();
  expect(root.textContent).toContain('C2 — 0 из 10');
  expect(store.german.peek().size).toBe(0);
  expect(store.settings.peek().deLevel).not.toBe('C1');
  click('Выбрать C1');
  expect(store.settings.peek().deLevel).toBe('C1');
  expect(finish).toHaveBeenCalledOnce();
  expect(hasSavedGermanSession('test')).toBe(false);
});
