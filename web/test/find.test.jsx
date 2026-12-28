// Search over the site (Ctrl+K) and the walk that shows where a feature is.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../src/lib/store.js';
import { createStorage } from '../src/lib/storage.js';
import { __resetRouter, startRouter } from '../src/lib/router.js';
import { routes } from '../src/routes.js';
import Find from '../src/views/find/Find.jsx';
import { TourHost } from '../src/views/guide/TourHost.jsx';
import { tour } from '../src/views/guide/tour.js';
import { findOpen } from '../src/lib/ui.js';

let root;
let closed;
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const input = () => document.querySelector('.find__input');
const type = (text) => act(() => { input().value = text; input().dispatchEvent(new Event('input', { bubbles: true })); });
const press = (key, el = input()) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
const titles = () => [...document.querySelectorAll('.find__item strong')].map((x) => x.textContent);
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));

beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  store.updateSettings({ onboardingDone: true });
  __resetRouter();
  history.replaceState(null, '', '#/');
  startRouter(routes);
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}]); // jsdom has no layout
  root = document.body.appendChild(document.createElement('div'));
  closed = 0;
});
afterEach(() => { act(() => render(null, root)); document.body.innerHTML = ''; tour.value = null; vi.restoreAllMocks(); });

describe('search', () => {
  beforeEach(async () => { act(() => render(<Find open onClose={() => { closed += 1; }} />, root)); await tick(20); });

  it('offers the main features first, then finds by any word and shows the place', () => {
    expect(titles()).toContain('Готовые варианты оформления');
    type('тёмная');
    expect(titles()[0]).toBe('Тёмная и светлая тема');
    expect(document.querySelector('.find__crumbs').textContent).toBe('Профиль → Оформление');
    type('ыыы');
    expect([titles(), document.querySelector('.find__none')?.textContent]).toEqual([[], expect.stringContaining('не нашлось')]);
  });

  it('starts the walk with Enter and opens the page at once with the button', async () => {
    type('озвучка');
    press('Enter');
    expect(closed).toBe(1);
    expect(tour.value.steps.map((s) => s.title)).toEqual(['Открой «Профиль»', 'Выбери «Настройки»', 'Голос и скорость речи']);
    act(() => button('Открыть').click());
    await tick(20);
    expect(location.hash).toBe('#/settings');
  });

  it('looks an English word up in the dictionary', async () => {
    type('serendipity');
    expect(titles()).toEqual(['Найти «serendipity» в словаре']);
    press('Enter');
    await tick(20);
    expect(location.hash).toBe('#/library?q=serendipity');
  });

  it('moves over the list with the arrows', () => {
    const at = () => document.querySelector('[role="option"][aria-selected="true"]').id;
    press('ArrowDown');
    expect([at(), input().getAttribute('aria-activedescendant')]).toEqual(['find-1', 'find-1']);
    press('ArrowUp');
    press('ArrowUp');
    expect(at()).toBe(`find-${titles().length - 1}`);
  });
});

describe('walk', () => {
  const steps = [
    { id: 'hub', title: 'Открой «Профиль»', text: 'Меню.', selectors: ['[data-nav="profile"]'] },
    { id: 'target', title: 'Голос', text: 'Озвучка слов.', selectors: ['[data-feature="voice"]'], path: '/settings' },
  ];
  const start = async (list) => {
    act(() => { tour.value = { steps: list, i: 0 }; render(<><a data-nav="profile">Профиль</a><details><summary>Ещё</summary><p data-feature="voice">Голос</p></details><TourHost /></>, root); });
    await tick(30);
  };
  const title = () => document.querySelector('.tour__title')?.textContent;

  it('goes step by step: the menu, then the page and the thing on it', async () => {
    await start(steps);
    expect([title(), document.querySelector('.tour__step').textContent, document.querySelectorAll('.tour__dot').length]).toEqual(['Открой «Профиль»', 'Шаг 1 из 2', 2]);
    act(() => button('Дальше').click());
    await tick(60);
    expect([title(), location.hash, document.querySelector('details').open]).toEqual(['Голос', '#/settings', true]);
    act(() => button('Назад').click());
    await tick(30);
    expect(title()).toBe('Открой «Профиль»');
    act(() => document.querySelector('.tour__spot').click()); // the lit element is the next step too
    await tick(60);
    act(() => button('Понятно').click());
    expect([document.querySelector('.tour'), tour.value]).toEqual([null, null]);
  });

  it('a single step has no dots; Escape closes it', async () => {
    await start(steps.slice(0, 1));
    expect([document.querySelector('.tour__step'), document.querySelector('.tour__dots')]).toEqual([null, null]);
    press('Escape', document.querySelector('.tour__card'));
    expect(tour.value).toBeNull();
  });

  it('keeps the shortcuts of the page silent and ends when the search opens', async () => {
    const behind = vi.fn();
    document.addEventListener('keydown', behind);
    await start(steps.slice(0, 1));
    press('1', document.querySelector('.tour__card'));
    press('ArrowLeft', document.body);
    expect(behind).not.toHaveBeenCalled();
    act(() => { findOpen.value = true; });
    expect(tour.value).toBeNull();
    findOpen.value = false;
    press('1', document.body);
    expect(behind).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', behind);
  });

  it('leaves the focus on the thing it showed', async () => {
    act(() => render(<><button data-nav="find">Поиск</button><TourHost /></>, root));
    act(() => { tour.value = { steps: [{ id: 'x', title: 'Поиск', text: 'Лупа.', selectors: ['[data-nav="find"]'] }], i: 0 }; });
    await tick(30);
    expect(document.activeElement.className).toBe('tour__card');
    press('Escape', document.querySelector('.tour__card'));
    expect(document.activeElement.textContent).toBe('Поиск');
  });
});
