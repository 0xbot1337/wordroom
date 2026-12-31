import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { dayKey, addDays, parseDay } from '../lib/date.js';
import { createStorage } from '../lib/storage.js';
import * as store from '../lib/store.js';
import { draftForToday } from '../study/checkpoint.js';
import { App } from '../app.jsx';
import { Rail, TabBar } from '../shell/Chrome.jsx';
import { route } from '../lib/router.js';
import { findOpen } from '../lib/ui.js';
import Dashboard from './Dashboard.jsx';
import { HeaderFocus } from './Header.jsx';
import { timer, __resetTimer, tick } from '../views/focus/timer.js';
import { PreviewProfile, previewProfile } from './PreviewProfile.jsx';
import Lesson, { materialTitle, learnedWords } from './Lesson.jsx';

vi.mock('../views/learn/plan.js', async (original) => ({
  ...await original(),
  loadCandidates: async () => ({ candidates: {words:[{c:'words',id:'one'}]} }),
}));

const today = dayKey();
const studyTitle = import.meta.env.MODE === 'redesign' ? 'Практика' : 'Учиться';
let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
const show = (node) => act(() => { render(node, root); });
const click = (label, parent = document) => act(() => {
  const button = [...parent.querySelectorAll('button')].find(el => el.textContent.trim() === label);
  expect(button, label).toBeTruthy();
  button.click();
});

describe('Say by Day preview', () => {
  it('counts known dictionary and personal words separately from phrases and other states', () => {
    expect(learnedWords(new Map())).toBe(0);
    expect(learnedWords([
      {c:'words',status:'known'}, {c:'custom',status:'known'}, {c:'colloc',status:'known'},
      {c:'words',status:'learning'}, {c:'words',status:'paused'}, {c:'phrasal',status:'known'},
    ])).toBe(2);
  });

  it('shows the current streak, distinguishes partial days and marks today in the four-week chart', async () => {
    store.daily.value = { date: today, lastActiveDate: addDays(today,-1), streak: 3 };
    store.reviews.value = [{ t: parseDay(today).getTime(), mode: 'card' }];
    await show(<Lesson today={today}/>);
    expect(root.querySelector('.sb-metrics').textContent).toContain('3 дня');
    expect(root.querySelectorAll('.sb-dot')).toHaveLength(28);
    expect(root.querySelectorAll('.sb-dot.goal')).toHaveLength(3);
    expect(root.querySelector('.sb-dot.active.current')).toBeTruthy();
    expect(root.querySelector('.sb-activity').getAttribute('href')).toBe('#/stats');
  });

  it('keeps the five hubs and the feature finder in the side rail', async () => {
    store.updateSettings({look:{layout:'side'}});
    await show(<App />);
    expect([...root.querySelectorAll('.rail__item')].map(a => a.textContent)).toEqual(['Сегодня',studyTitle,'Словарь','Экзамены','Профиль']);
    act(()=>root.querySelector('[data-nav="find"]').click());
    expect(findOpen.value).toBe(true);
    findOpen.value=false;
  });

  it('keeps one header across the preview, with Home first, Plus last and a login link or avatar', async () => {
    store.updateSettings({look:{layout:'top'}});
    const original=route.peek();
    try {
      route.value={...original,def:null,path:'/',name:'today'};
      await show(<App/>);
      const shortcuts=()=>[...root.querySelectorAll('.sd-shortcut')].map(a=>[a.textContent,a.getAttribute('href')]);
      if (import.meta.env.MODE === 'redesign') {
        const expected = [
          ['Главная','#/'],
          ['Статистика','#/stats'], ['Настройки','#/settings'],
          ['Тест уровня','#/placement'], ['Гайд','#/guide'], ['Подписка','#/plus'],
        ];
        const header=root.querySelector('.sd-home-header');
        const tools=header.querySelector('.sd-home-tools').innerHTML;
        for (const path of [...expected.map(([,href])=>href.slice(1)), '/settings/look','/sources','/account','/study','/exams','/library','/learn','/plan','/onboarding']) {
          await act(()=>{route.value={...original,def:null,path,meta:{session:path==='/learn',bare:path==='/onboarding'}};});
          expect(root.querySelector('.sd-home-header')).toBe(header);
          expect(root.querySelectorAll('header')).toHaveLength(1);
          expect(shortcuts()).toEqual(expected);
          expect(header.querySelector('.sd-home-tools').innerHTML).toBe(tools);
          const selected = path === '/settings/look' ? '#/settings' : expected.find(([,href])=>href==='#'+path)?.[1];
          expect(root.querySelector('.sd-shortcut[aria-current]')?.getAttribute('href')).toBe(selected);
          expect(Boolean(root.querySelector('.sections'))).toBe(path==='/library');
        }
        expect(root.querySelector('.sd-shortcut svg')).toBeNull();
        expect(root.querySelector('.rail__nav')).toBeNull();
        const account=()=>header.querySelector('[data-nav="course"] + [data-nav="profile"]');
        expect(root.querySelector('.sd-shortcuts > :last-child').dataset.nav).toBe('plus');
        expect(account().getAttribute('href')).toBe('#/account');
        expect(account().textContent).toBe('Войти');
        expect(account().querySelector('.avatar')).toBeNull();
        await act(()=>{ store.auth.value={ user:{ name:'Анна', avatar:'set:book' } }; });
        expect(account().getAttribute('aria-label')).toBe('Профиль');
        expect(account().getAttribute('href')).toBe('#/account');
        expect(account().textContent).toBe('');
        expect(account().querySelector('.avatar__art')).toBeTruthy();
        await act(()=>{ store.auth.value=null; });
        expect(account().textContent).toBe('Войти');
        expect(account().getAttribute('aria-label')).toBeNull();
        await act(()=>{route.value={...original,def:null,path:'/de/stats'};});
        expect(shortcuts()[0]).toEqual(['Главная','#/de']);
        expect(shortcuts()[1]).toEqual(['Статистика','#/de/stats']);
        expect(shortcuts()[3]).toEqual(['Тест уровня','#/de/test']);
        for (const layout of ['side','slim','dock','top']) {
          await act(()=>store.updateSettings({look:{layout}}));
          expect(root.querySelectorAll('.sd-home-header')).toHaveLength(1);
          expect(root.querySelector('.topbar,.rail__tools,.rail__sub')).toBeNull();
        }
      } else {
        expect(shortcuts()).toHaveLength(0);
        expect(root.querySelectorAll('.rail__item')).toHaveLength(5);
      }
    } finally {
      await act(()=>{route.value=original;});
    }
  });

  it.runIf(import.meta.env.MODE === 'redesign')('previews the avatar without signing in or changing progress', async () => {
    const saved = route.peek();
    const progress = store.progress.peek();
    try {
      await show(<PreviewProfile/>);
      await click('Войти в демопрофиль');
      expect(previewProfile.value).toBe(true);
      expect(store.isSignedIn.value).toBe(false);
      expect(store.progress.peek()).toBe(progress);
      await click('Выйти из демопрофиля');
      expect(previewProfile.value).toBe(false);
      expect(store.auth.value).toBeNull();
    } finally {
      previewProfile.value = false;
      route.value = saved;
    }
  });

  it('opens the profile from both menus and keeps the learner’s own avatar', async () => {
    store.updateSettings({look:{layout:'side'}});
    await show(<><Rail/><TabBar/></>);
    const profiles = root.querySelectorAll('a[data-nav="profile"]');
    expect(profiles).toHaveLength(2);
    for (const link of profiles) {
      expect(link.getAttribute('href')).toBe('#/account');
      expect(link.textContent).toBe('Профиль');
      if (import.meta.env.MODE === 'redesign') expect(link.querySelector('.sd-guest')).toBeTruthy();
    }
    await act(()=>{ store.auth.value={ user:{ name:'Анна', avatar:'set:book' } }; });
    for (const link of profiles) {
      expect(link.querySelector('.avatar__art')).toBeTruthy();
      expect(link.querySelector('.sd-guest')).toBeNull();
    }
  });

  it('puts search and add above the daily plan and four illustrated links below it', async () => {
    await show(<Dashboard/>);
    const plan = root.querySelector('.sb-plan');
    expect(plan.querySelector('img')).toBeNull();
    expect(plan.querySelector('[role="progressbar"]')).toBeTruthy();
    const row = root.querySelector('.sb-panels');
    expect(plan.parentElement.nextElementSibling).toBe(row);
    expect(plan.nextElementSibling.className).toBe('sb-notes');
    expect(row.children).toHaveLength(4);
    expect([...row.querySelectorAll('a.sb-section')].map(link => [
      link.getAttribute('href'), link.querySelector('h2').textContent, Boolean(link.querySelector('img[src]')),
    ])).toEqual([
      ['#/study', studyTitle, true],
      ['#/library', 'Словарь', true],
      ['#/exams', 'Экзамены', true],
      ['#/placement', 'Тест уровня', true],
    ]);
    expect(row.querySelector('.sb-caption .sb-tile')).toBeNull();
    expect(row.querySelectorAll('.sb-caption .sb-white svg')).toHaveLength(4);
    expect(row.querySelectorAll('button')).toHaveLength(0);
    expect(root.querySelector('.sb-phrase, .sb-practice')).toBeNull();
    expect(plan.parentElement.previousElementSibling).toBe(root.querySelector('.sb-tools'));
    expect(root.querySelector('.sb-wrap').lastElementChild.tagName).toBe('FOOTER');
    expect(root.querySelector('footer a[href="#/sources"]').textContent).toBe('Источники');
    expect(root.querySelector('select')).toBeNull();
  });

  it('changes all six levels inside the plan without an overlay', async () => {
    store.updateSettings({level:'A1'});
    await show(<Dashboard/>);
    const quick=root.querySelector('.sb-quick-level');
    for(const level of ['B1','C2']){
      await act(()=>quick.click());
      expect(root.querySelectorAll('.sb-plan .sb-levels button')).toHaveLength(6);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      await click(level,root.querySelector('.sb-levels'));
      expect(store.settings.value.level).toBe(level);
      expect(quick.getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('shows saved notes and saves new entries in the same store', async () => {
    store.updateFocus(()=>({notes:[{text:'existing note'}]}));
    await show(<Dashboard/>);
    const panel=root.querySelector('.sb-notes');
    expect(panel.textContent).toContain('existing note');
    const entry=panel.querySelector('textarea');
    entry.value='Second note';
    await act(()=>entry.dispatchEvent(new Event('input',{bubbles:true})));
    await click('Добавить',panel);
    expect(store.focus.value.notes.map(n=>n.text)).toEqual(['Second note','existing note']);
    await act(()=>panel.querySelector('[aria-label="Удалить заметку"]').click());
    expect(store.focus.value.notes.map(n=>n.text)).toEqual(['existing note']);
  });

  it('opens the timer menu and lets Escape dismiss it without choosing', async () => {
    await show(<HeaderFocus/>);
    const trigger=root.querySelector('.sd-duration [role="combobox"]');
    await act(()=>trigger.click());
    expect(document.querySelector('.sb-menu [data-value="25"]').textContent).toBe('25 мин');
    await act(()=>trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
    expect(document.querySelector('.sb-menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it.runIf(import.meta.env.MODE === 'redesign')('keeps the focus timer immediately before search while switching pages', async () => {
    const original = route.peek();
    try {
      route.value = { ...original, path:'/', def:null };
      await show(<App/>);
      const group = root.querySelector('.sd-focus');
      expect(group.nextElementSibling.dataset.nav).toBe('find');
      expect(group.querySelector('[data-nav="focus"]')).toBeNull();
      expect(group.querySelector('[data-nav="music"]').textContent).toBe('Музыка');
      await act(() => group.querySelector('[role="combobox"]').click());
      await act(() => document.querySelector('.sb-menu [data-value="45"]').click());
      expect(store.focus.value.duration).toBe(45);
      await act(() => group.querySelector('[aria-label="Запустить таймер"]').click());
      const deadline = timer.value.deadline;
      await act(() => { route.value = { ...original, path:'/library', def:null }; });
      expect(root.querySelector('.sd-focus')).toBe(group);
      expect(timer.value.deadline).toBe(deadline);
      await act(() => tick(deadline - 2698000));
      expect(group.querySelector('[role="timer"]').textContent).toBe('44:58');
      await act(() => group.querySelector('[aria-label="Пауза таймера"]').click());
      expect(timer.value.running).toBe(false);
      await act(() => group.querySelector('[aria-label="Сбросить таймер"]').click());
      expect(group.querySelector('[role="timer"]').textContent).toBe('45:00');
    } finally {
      await act(() => { __resetTimer(); route.value = original; });
    }
  });

  it('keeps the activity history and dictionary search without the weekly collection table', async () => {
    await show(<Dashboard/>);
    expect(root.querySelectorAll('.sb-dot')).toHaveLength(28);
    expect(root.querySelector('[aria-label="Ближайшие повторения"]')).toBeNull();
    expect(root.querySelector('[aria-label="Следующая неделя"]')).toBeNull();
    expect(root.querySelector('.sb-tools a[href="#/stats"]')).toBeNull();
    expect(root.querySelector('.sb-tools a[href="#/library/mine?add=1"]')).toBeTruthy();
    const form = root.querySelector('form[role="search"]');
    const input = form.querySelector('input');
    input.value = '  pick up  ';
    await act(()=>input.dispatchEvent(new Event('input', {bubbles:true})));
    await act(()=>form.requestSubmit());
    expect(window.location.hash).toBe('#/library?q=pick%20up');
    window.history.replaceState(null, '', '/');
  });

  it('saves both counts, the material selection, route and speech inline', async () => {
    store.updateSettings({dailyNew:10,dailyReviews:20,dailyContent:['words'],autoplay:true,usePath:true});
    await show(<Lesson today={today}/>);
    await act(()=>root.querySelector('[aria-label="Новых слов: больше"]').click());
    await act(()=>root.querySelector('[aria-label="Повторений: меньше"]').click());
    await act(()=>root.querySelector('.sb-category').click());
    await click('Фразовые глаголы');
    await click('Готово');
    await click('Маршрут');
    await click('Озвучка');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(store.settings.value).toMatchObject({dailyNew:15,dailyReviews:10,usePath:false,autoplay:false});
    expect(store.settings.value).not.toHaveProperty('dailyMinutes');
    expect(materialTitle(store.settings.value.dailyContent)).toBe('2 категории');
  });

  it('offers new words without resetting the chosen collection when there are no reviews', async () => {
    store.updateSettings({dailyNew:0,dailyReviews:10,dailyContent:['words']});
    await show(<Lesson today={today}/>);
    await vi.waitFor(()=>expect(root.textContent).toContain('Взять 5 новых слов'));
    await click('Взять 5 новых слов');
    expect(store.settings.value).toMatchObject({dailyNew:5,dailyContent:['words']});
    await vi.waitFor(()=>expect(root.querySelector('.sd-start')).toBeTruthy());
  });

  it('keeps unlimited reviews and custom lesson sizes from the new planner', async () => {
    store.updateSettings({dailyReviews:1000,dailyNew:37});
    await show(<Lesson today={today}/>);
    expect([...document.querySelectorAll('.count__input')].map(el=>el.value)).toEqual(['37','Все']);
    expect(store.settings.value).toMatchObject({dailyNew:37,dailyReviews:1000});
  });

  it('resumes a saved lesson and requires confirmation to replace its unfinished queue', async () => {
    store.saveLesson({ v: 1, date: today, owner: null, session: {
      queue: [{ key: 'second' }], log: [{ key: 'first' }], words: { first: {}, second: {} },
    } });
    await show(<Lesson today={today} />);
    expect(root.textContent).toContain('Пройдено 1 из 2');
    expect(root.querySelector('.sd-start').textContent).toBe('Продолжить');
    const adjust=()=>act(()=>root.querySelector('[aria-label="Новых слов: больше"]').click());
    const initial=store.settings.value.dailyNew;
    await adjust();
    expect(store.settings.value.dailyNew).toBe(initial);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(draftForToday()).toBeTruthy();
    await click('Отмена');
    expect(draftForToday()).toBeTruthy();
    expect(store.settings.value.dailyNew).toBe(initial);
    await adjust();
    await vi.waitFor(()=>expect(root.querySelector('.sb-confirm button:last-child').disabled).toBe(false));
    await click('Собрать заново');
    expect(draftForToday()).toBeNull();
    expect(store.settings.value.dailyNew).toBeGreaterThan(initial);
  });
});
