// The panel «Задания экзамена» and the real result, with the server replaced.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { mergeEdit } from '../src/lib/exam-edits.js';
import { auth } from '../src/lib/store.js';

const item = (id) => ({ id, type: 'write', q: `Q ${id}`, answers: ['x'], why: 'Старое.', level: 'easy', st: 2, v: 'v1' });
vi.mock('../src/lib/data.js', async (original) => ({ ...(await original()), getExamsIndex: async () => ({ exams: [{ id: 'ct', topics: [{ file: 'f' }], tests: [] }] }), fetchData: async () => ({ id: 'a5', title: 'A5', sets: [{ id: 's', items: [item('X'), item('Y')] }] }) }));
const { default: ExamBank } = await import('../src/views/admin/ExamBank.jsx');
const { RealResult } = await import('../src/views/exams/prep/RealResult.jsx');

let root, sent, edits, reports;
const json = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body });
const last = (id) => { const mine = edits.filter((e) => e.item === id), n = mine.filter((e) => e.undone_at).length; return mine.length ? `${mine.at(-1).id}${n ? `:${n}` : ''}` : null; }; // as on the server
const store = (b) => { const id = String(edits.length + 1); edits.push({ id, grp: 'a5', item: b.item, action: b.action, patch: b.patch, base: { answers: ['x'], why: 'Старое.' }, version: 'v1', created_at: '2027-01-01', undone_at: null, reason: '' }); return json({ ok: true, id }); };
const server = async (url, { method, body }) => {
  const path = String(url), b = body && JSON.parse(body);
  if (method !== 'GET') sent.push({ method, path, body: b });
  if (path.endsWith('/edits')) return b.expect === last(b.item) ? store(b) : json({ error: { code: 'conflict', message: 'Обнови страницу.' } }, 409);
  if (path.endsWith('/stats')) return json({ items: [] });
  if (path.endsWith('/calibration')) return json({ n: 0, min: 10 });
  return json(path.endsWith('/real') ? { ok: true } : { queue: [], reports, edits: [...edits].reverse() });
};
const wait = (fn) => vi.waitFor(fn, { timeout: 4000 });
const button = (text, where = document) => { const b = [...where.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith(text)); if (!b) throw new Error(`no «${text}»: ${document.body.textContent.slice(0, 500)}`); return b; };
const write = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
const card = (id) => [...root.querySelectorAll('.panel')].find((p) => p.textContent.includes(`a5 · ${id} ·`));

beforeEach(() => { sent = []; edits = []; reports = []; vi.stubGlobal('fetch', vi.fn(server)); root = document.body.appendChild(document.createElement('div')); });
afterEach(() => { render(null, root); root.remove(); vi.unstubAllGlobals(); });

describe('owner\'s panel', () => {
  const openAll = async () => { render(h(ExamBank, { fail: () => {} }), root); await wait(() => button('Все:')); button('Все:').click(); await wait(() => expect(card('X')).toBeTruthy()); };
  it('a form opened before a change in another window does not overwrite it', async () => {
    await openAll();
    button('Изменить', card('X')).click();
    await wait(() => expect(card('X').querySelectorAll('textarea')).toHaveLength(3));
    store({ item: 'X', action: 'edit', patch: { answers: ['другое окно'] } });
    button('На повторную', card('Y')).click(); // reloads all the data
    await wait(() => expect(card('X').textContent).toContain('другое окно'));
    write(card('X').querySelectorAll('textarea')[2], 'Новое.');
    for (let n = 2; n <= 3; n++) { // the second click must not pass either
      await wait(() => expect(button('Сохранить', card('X')).disabled).toBe(false));
      button('Сохранить', card('X')).click();
      await wait(() => expect(sent).toHaveLength(n));
      expect(sent.at(-1).body).toMatchObject({ item: 'X', action: 'edit', expect: null });
      await wait(() => expect(card('X').querySelector('[role=alert]')?.textContent).toContain('открой правку заново'));
    }
    expect(edits.filter((e) => e.item === 'X')).toHaveLength(1);
    button('Отмена', card('X')).click();
    await wait(() => button('Изменить', card('X')).click());
    await wait(() => expect(card('X').querySelectorAll('textarea')[1].value).toBe('другое окно'));
    write(card('X').querySelectorAll('textarea')[2], 'Новое.');
    await wait(() => expect(button('Сохранить', card('X')).disabled).toBe(false));
    button('Сохранить', card('X')).click();
    await wait(() => expect(edits.at(-1)).toMatchObject({ item: 'X', patch: { answers: ['другое окно'], why: 'Новое.' } }));
  });
  it('a form opened before an undo in another window does not bring the undone text back', async () => {
    store({ item: 'X', action: 'edit', patch: { answers: ['другой ключ'] } });
    await openAll();
    expect(button('Отменить это', card('X'))).toBeTruthy();
    button('Изменить', card('X')).click();
    await wait(() => expect(card('X').querySelectorAll('textarea')).toHaveLength(3));
    expect(card('X').textContent).not.toContain('Отменить это решение'); // not under an open form
    edits[0].undone_at = '2027-01-02';
    write(card('X').querySelectorAll('textarea')[2], 'Новое.');
    await wait(() => expect(button('Сохранить', card('X')).disabled).toBe(false));
    button('Сохранить', card('X')).click();
    await wait(() => expect(card('X').querySelector('[role=alert]')?.textContent).toContain('открой правку заново'));
    expect(edits).toHaveLength(1);
    button('Отмена', card('X')).click();
    await wait(() => button('Исключить', card('X')).click());
    await wait(() => expect(edits.at(-1)).toMatchObject({ item: 'X', action: 'exclude' }));
  });
  it('a task excluded and then sent to a second check says that it is hidden and can be returned', async () => {
    store({ item: 'X', action: 'exclude' }); store({ item: 'X', action: 'recheck' });
    await openAll();
    expect(card('X').textContent).toContain('Требует редакторской проверки');
    expect(card('X').textContent).toContain('Сейчас скрыто на сайте'); expect(card('Y').textContent).not.toContain('Сейчас скрыто');
    expect(button('Исключённые').textContent).toBe('Исключённые: 1');
    button('Вернуть', card('X')).click();
    await wait(() => expect(edits.at(-1)).toMatchObject({ item: 'X', action: 'restore' }));
    await wait(() => expect(card('X').textContent).not.toContain('Сейчас скрыто'));
    expect(button('Исключить', card('X'))).toBeTruthy();
  });
  it('a remark on the text before the edit is marked so', async () => {
    edits = [{ id: '7', grp: 'a5', item: 'X', action: 'edit', patch: { q: 'New X' }, base: { q: 'Q X' }, version: 'v1', created_at: '2027-01-01', undone_at: null, reason: '' }];
    reports = [['старая', 'v1'], ['новая', mergeEdit(item('X'), { p: { q: 'New X' }, b: { q: 'Q X' } }).item.v]].map(([message, version], id) => ({ id, grp: 'a5', item: 'X', category: 'key', message, version, created_at: '2027-01-01' }));
    await openAll();
    const line = (t) => [...card('X').querySelectorAll('p')].find((p) => p.textContent.includes(t)).textContent;
    expect(line('старая')).toContain('о прежней версии');
    expect(line('новая')).not.toContain('о прежней версии');
  });
});

describe('real result', () => {
  it('reaches the server when the learner agrees to share it', async () => {
    const was = auth.value;
    auth.value = { user: { id: 1 }, token: 't' };
    try {
      render(h(RealResult, { exam: { id: 'ct' }, forecast: { scaled: { lo: 60.4, mid: 68, hi: 76 }, variants: 3 } }), root);
      button('Уже сдал?').click();
      await wait(() => expect(document.querySelector('input[type=number]')).toBeTruthy());
      write(document.querySelector('input[type=number]'), '70');
      document.querySelector('[role=switch], input[type=checkbox]').click();
      await wait(() => expect(button('Сохранить').disabled).toBe(false));
      await new Promise((r) => setTimeout(r, 30));
      button('Сохранить').click();
      await wait(() => expect(sent).toHaveLength(1));
      expect(sent[0]).toMatchObject({ method: 'PUT', path: '/api/exams/ct/real', body: { score: 70, lo: 60, mid: 68, hi: 76, variants: 3, consent: true } });
    } finally { auth.value = was; }
  });
});
