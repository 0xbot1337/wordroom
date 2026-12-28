import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { dayKey } from '../lib/date.js';
import { createStorage } from '../lib/storage.js';
import * as store from '../lib/store.js';
import { draftForToday } from '../study/checkpoint.js';
import { PreviewHeader } from './Header.jsx';
import Lesson, { materialTitle } from './Lesson.jsx';

vi.mock('../views/learn/plan.js', async (original) => ({
  ...await original(),
  loadCandidates: async () => ({ candidates: {} }),
}));

const today = dayKey();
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
  it('keeps three primary destinations and finds secondary pages by name', async () => {
    await show(<PreviewHeader />);
    expect([...root.querySelectorAll('nav a')].map(a => a.textContent)).toEqual(['Сегодня','Практика','Словарь']);
    await click('Ещё');
    const field = document.querySelector('input[type="search"]');
    act(() => {
      field.value = 'грамм';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(document.querySelector('.sd-found a').getAttribute('href')).toBe('#/grammar');
  });

  it('updates the time in place but discards unconfirmed changes to the lesson', async () => {
    store.updateSettings({ dailyMinutes: 15, dailyContent: ['words'] });
    await show(<Lesson today={today} />);
    const picker = root.querySelector('select[aria-label="Время занятия"]');
    await act(() => {
      picker.value = '10';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(store.settings.value.dailyMinutes).toBe(10);
    await click('Настроить');
    await click('Фразовые глаголы');
    await click('Отмена');
    expect(store.settings.value.dailyContent).toEqual(['words']);
    await click('Настроить');
    await click('Фразовые глаголы');
    await click('Применить');
    expect(materialTitle(store.settings.value.dailyContent)).toBe('2 категории');
  });

  it('resumes a saved lesson and requires confirmation to replace its unfinished queue', async () => {
    store.saveLesson({ v: 1, date: today, owner: null, session: {
      queue: [{ key: 'second' }], log: [{ key: 'first' }], words: { first: {}, second: {} },
    } });
    await show(<Lesson today={today} />);
    expect(root.textContent).toContain('Пройдено 1 из 2');
    expect(root.querySelector('.sd-start').textContent).toBe('Продолжить');
    await click('Изменить план');
    await click('Изменить план', document.querySelector('[role="dialog"]'));
    expect(draftForToday()).toBeTruthy();
    await click('Отмена');
    expect(draftForToday()).toBeTruthy();
    await click('Изменить план');
    await click('Изменить план', document.querySelector('[role="dialog"]'));
    await click('Собрать заново');
    expect(draftForToday()).toBeNull();
  });
});
