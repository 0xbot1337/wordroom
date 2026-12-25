// The grammar route on screen: a step from the first question to the saved result, and the card for the next one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';

const item = (n) => ({ n, q: `Sentence ${n} ___.`, options: ['a) yes', 'b) no', 'c) maybe'], answers: ['a'], note: null });
const practice = { id: 'p', lesson: 'l1', parts: [{ title: 'Часть 1. Present Simple', exercises: [{ id: 'e1', n: 1, title: 'Choice', level: 'A1', kind: 'choice', instruction: 'Выбери.', items: Array.from({ length: 12 }, (_, i) => item(i + 1)) }] }] };
const lesson = { id: 'l1', sections: [{ title: 'Present Simple: образование', blocks: [{ t: 'p', text: 'Правило шага' }] }] };
const index = {
  grammar: [{ id: 'l1', n: 1, title: 'Simple Tenses', file: 'lesson', practice: 'practice' }], speaking: [], order: null,
  route: [{ id: '01.1.A1', lesson: 'l1', part: 0, level: 'A1', title: 'Present Simple', ex: ['e1'], items: 12 }],
};
vi.mock('../src/lib/data.js', async (load) => ({
  ...(await load()),
  getLessonsIndex: async () => index,
  getLessonFile: async (file) => (file === 'lesson' ? lesson : practice),
}));

const { theory, updateTheory } = await import('../src/lib/store.js');
const { default: RouteSession } = await import('../src/views/grammar/RouteSession.jsx');
const { RouteCard } = await import('../src/views/grammar/RouteCard.jsx');
const { Activities } = await import('../src/views/path/Practice.jsx');

let root;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });
const show = async (view) => { await act(async () => { render(view, root); }); await settle(); };
const control = (name) => [...root.querySelectorAll('button, a')].find((b) => b.textContent.includes(name));
const press = async (name) => { const el = control(name); if (!el) throw new Error(`no «${name}» in: ${root.textContent}`); await act(async () => { el.click(); }); await settle(); };
const answer = async (option) => { await press(option); await press('Дальше'); };

beforeEach(() => {
  window.scrollTo = () => {};
  root = document.body.appendChild(document.createElement('div'));
  updateTheory({ route: { level: 'A1', steps: {} } });
});
afterEach(() => { act(() => render(null, root)); root.remove(); });

describe('«Разбор ошибок» of the daily lesson', () => {
  const block = async () => { await show(<Activities tasks={['fix']} onDone={() => {}} />); for (let i = 0; i < 50 && !control('yes') && !root.textContent.includes('Артикли'); i++) await settle(); };

  it('checks a due step of the route and moves it on', async () => {
    updateTheory({ path: {}, route: { level: 'A1', steps: { '01.1.A1': [1, '2026-01-01', 6, 6] } } });
    await block();
    expect(root.textContent).toContain('Проверка пройденного');
    await answer('yes');
    await answer('no');
    expect(root.textContent).toContain('Разбор ошибок · верно 1 из 2');
    expect(theory.value.route.steps['01.1.A1']).toMatchObject({ 0: 0, 2: 7, 3: 8 });
    expect(theory.value.path.history).toMatchObject([{ kind: 'fix', score: null }]);
  });

  it('takes turns with the drills while a topic of «Моя практика» has mistakes', async () => {
    const route = { level: 'A1', steps: { '01.1.A1': [1, '2026-01-01', 6, 6] } };
    updateTheory({ path: { errors: { article: 3 } }, route });
    await block();
    expect(root.textContent).toContain('Артикли');
    await act(() => render(null, root));
    updateTheory({ path: { errors: { article: 3 }, counts: { fix: 1 } }, route });
    await block();
    expect(root.textContent).toContain('Проверка пройденного');
  });

  it('practises the last failed step without closing it, and keeps the drills when there is nothing to check', async () => {
    updateTheory({ path: {}, route: { level: 'A1', steps: { '01.1.A1': [0, '2099-01-01', 1, 6] } } });
    await block();
    expect(root.textContent).toContain('Тема, в которой были ошибки');
    await answer('yes');
    await answer('yes');
    expect(theory.value.route.steps['01.1.A1']).toEqual([0, '2099-01-01', 1, 6]);
    await act(() => render(null, root));
    updateTheory({ path: {}, route: { level: 'A1', steps: {} } });
    await block();
    expect(root.textContent).toContain('Артикли');
  });
});

describe('a step of the route', () => {
  it('skips the rule for those who know it and is saved', async () => {
    await show(<RouteSession />);
    for (let i = 0; i < 6; i++) await answer('yes');
    expect(root.textContent).not.toContain('Правило шага');
    await press('Пропустить');
    expect(root.textContent).toContain('Шаг пройден');
    expect(theory.value.route.steps['01.1.A1']).toMatchObject({ 0: 1, 2: 6, 3: 6 });
  });

  it('shows the rule after a mistake, repeats what was wrong and opens the step again', async () => {
    await show(<RouteSession />);
    for (let i = 0; i < 3; i++) await answer('no');
    expect(root.textContent).toContain('Правило шага');
    await press('К практике');
    for (let i = 0; i < 6; i++) await answer('no');
    expect(root.textContent).toContain('ещё раз');
    for (let i = 0; i < 6; i++) await answer('yes');
    const field = root.querySelector('textarea');
    await act(async () => { field.value = 'I like green tea.'; field.dispatchEvent(new Event('input', { bubbles: true })); });
    await press('Сохранить');
    expect(root.textContent).toContain('Шаг стоит повторить');
    expect(theory.value.route.steps['01.1.A1']).toMatchObject({ 0: 0, 2: 0, 3: 6 });
    expect(theory.value.route.mine[0].text).toBe('I like green tea.');
  });

  it('the card invites a new learner and then names the next step', async () => {
    updateTheory({ route: undefined });
    await show(<RouteCard />);
    expect(root.textContent).toContain('Вся грамматика одним маршрутом');
    await act(async () => { updateTheory({ route: { level: 'A1', steps: {} } }); });
    await settle();
    expect(control('Шаг на сегодня')).toBeTruthy();
    expect(root.textContent).toContain('Present Simple');
  });
});
