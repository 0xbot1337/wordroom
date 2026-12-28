// @vitest-environment jsdom
import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroupTasks } from '../src/components/GroupTasks.jsx';
import { api } from '../src/lib/api.js';
import { auth, online } from '../src/lib/store.js';
import Groups from '../src/views/groups/Groups.jsx';

const LIST = { joined: [{ id: 2, name: 'Вторник', teacher: 'Олег', tasks: [{ id: 5, title: 'Тема', path: '/themes/my-day', due: '2026-12-30', done: false }] }], own: [{ id: 1, name: '9 Б', code: 'ABCDEFGH', members: 1 }] };
const GROUP = { id: 1, name: '9 Б', code: 'ABCDEFGH', tasks: [{ id: 7, title: 'Письмо', path: '/writing', due: null }], members: [{ id: 'u', name: 'Анна', days: 3, minutes: { reading: 12 }, right: 80, done: [7] }] };

let box;
const show = (node) => { box = document.createElement('div'); document.body.append(box); render(node, box); };
const wait = (test) => vi.waitFor(() => { const r = test(); if (!r) throw new Error(box.textContent); return r; });
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
afterEach(() => { if (box) { render(null, box); box.remove(); } vi.restoreAllMocks(); auth.value = null; });

describe('groups', () => {
  it('says what the teacher sees before joining and shows the week to the teacher', async () => {
    auth.value = { user: { id: 'me' } };
    vi.spyOn(api, 'get').mockImplementation(async (p) => (p === '/api/groups' ? LIST : GROUP));
    const post = vi.spyOn(api, 'post').mockResolvedValue({ name: '10 А', teacher: 'Ирина' });
    show(<Groups />);
    const code = await wait(() => box.querySelector('[aria-label="Код группы"]'));
    code.value = 'QWERTYUP'; code.dispatchEvent(new Event('input', { bubbles: true }));
    (await wait(() => !button('Найти').disabled && button('Найти'))).click();
    await wait(() => /Почту, слова, тексты и заметки он не увидит/.test(box.textContent));
    expect(post).toHaveBeenCalledTimes(1);
    button('9 Б').click();
    await wait(() => box.textContent.includes('Анна'));
    for (const text of ['12 мин', '80%', 'сделали 1 из 1']) expect(box.textContent).toContain(text);
  });
  it('marks a task of the group', async () => {
    auth.value = { user: { id: 'me' } }; online.value = true;
    vi.spyOn(api, 'get').mockResolvedValue(LIST);
    const post = vi.spyOn(api, 'post').mockResolvedValue({});
    show(<GroupTasks />);
    (await wait(() => button('Отметить'))).click();
    await wait(() => button('Сделано'));
    expect(post).toHaveBeenCalledWith('/api/groups/2/tasks/5/done', { done: true });
  });
});
