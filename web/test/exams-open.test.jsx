// Tasks of TOEFL and IELTS: recordings, building a sentence, writing and speaking.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';

const spoken = [];
vi.mock('../src/lib/speech.js', async (load) => ({
  ...(await load()),
  playSentence: async (text, { selectedVoice }) => { spoken.push([text, selectedVoice]); return true; },
  stop: () => {},
  deviceVoices: { peek: () => [{ key: 'device:zira', name: 'Microsoft Zira' }, { key: 'device:david', name: 'Microsoft David' }], value: [] },
}));

const { PracticeRun } = await import('../src/views/exams/Practice.jsx');
const { sentences, voiceFor } = await import('../src/views/exams/listen.jsx');
const { answerText, countWords, gradeTest, isRight, mixSize, orderPieces, scaleScore } = await import('../src/views/exams/model.js');

const ORDER = { id: 'o1', type: 'order', q: 'Where is Tom?', parts: ['he', 'has', 'already', 'left'], extra: ['is'], end: '.', also: ['he already has left'], why: 'Present Perfect.' };
const ESSAY = { id: 'e1', type: 'essay', q: 'Write to your neighbour.\n\nAsk for help.', minutes: 7, words: [25, 60], model: 'Dear Ann, could you help me?', checks: ['Есть просьба', 'Есть причина', 'Есть приветствие'], why: 'Все пункты раскрыты.' };
const SPEAK = { id: 's1', type: 'speak', q: 'Ответь на вопрос.', say: 'What do you do?', seconds: 45, model: 'I study.', checks: ['Есть ответ', 'Есть пример', 'Без долгих пауз'], why: 'Коротко и ясно.' };
const HEARD = { audio: [{ who: 'Ann', voice: 'f', text: 'Hi, Mr. Lee. Is the library open?' }, { who: 'Lee', voice: 'm', text: 'It opens at nine.' }] };
let n = 0;
const topic = (items, passages) => ({ id: `t${n++}`, title: 'T', sets: [{ id: 'a', title: 'Набор', instruction: '', passages, items }] });
const pick = (words) => words.map((w) => orderPieces(ORDER).indexOf(w));

let root;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
const show = async (t) => { await act(async () => { render(<PracticeRun exam={{ id: 'x' }} topic={t} run="set:a" onRestart={() => {}} />, root); }); await settle(); };
const press = async (name) => {
  const el = [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === name || b.textContent.includes(name));
  if (!el) throw new Error(`no «${name}» in: ${root.textContent}`);
  await act(async () => { el.click(); });
  await settle();
};
beforeEach(() => { window.scrollTo = () => {}; spoken.length = 0; root = document.body.appendChild(document.createElement('div')); });
afterEach(() => { act(() => render(null, root)); root.remove(); });

describe('answers', () => {
  it('a sentence is right in the main order and in the listed one', () => {
    expect([...orderPieces(ORDER)].sort()).toEqual(['already', 'has', 'he', 'is', 'left']);
    expect(orderPieces(ORDER)).toEqual(orderPieces({ ...ORDER }));
    expect(isRight(ORDER, pick(['he', 'has', 'already', 'left']))).toBe(true);
    expect(isRight(ORDER, pick(['he', 'already', 'has', 'left']))).toBe(true);
    expect(isRight(ORDER, pick(['he', 'is', 'already', 'left']))).toBe(false);
    expect(isRight(ORDER, pick(['he', 'has']))).toBe(false);
    expect(answerText(ORDER)).toBe('he has already left.');
  });
  it('an open answer counts by its checklist', () => {
    expect(isRight(ESSAY, { shown: true, checks: [0, 1, 2] })).toBe(true);
    expect(isRight(ESSAY, { shown: true, checks: [0, 1] })).toBe(false);
    expect(isRight(ESSAY, '')).toBe(false);
    expect(countWords("I don't know, e-mail me at 5.30!")).toBe(7);
    expect(mixSize(topic([ESSAY]).sets)).toBe(4);
  });
  it('bands go in halves', () => {
    expect(scaleScore([[0, 0], [16, 5], [23, 6]], 20)).toBe(5.5);
    expect(gradeTest({ sections: [{ title: 'S', items: [ORDER] }] }, { o1: pick(['he', 'has', 'already', 'left']) }).points).toBe(1);
  });
});

describe('answers of different levels', () => {
  it('switch between the bands and give the words of the topic', async () => {
    const text = (band) => ({ band, text: `This answer is for band ${band}.`, note: `Чем хорош балл ${band}` });
    const item = { ...SPEAK, model: text('6').text, models: [text('5'), text('6'), text('7')], useful: [{ en: 'keep fit', ru: 'быть в форме' }] };
    await show(topic([item]));
    await press('Сравнить с образцом');
    const models = () => root.querySelector('.exm-models').textContent;
    expect(models()).toContain('for band 6');
    await press('Балл 7');
    expect(models()).toContain('for band 7');
    expect(models()).not.toContain('for band 6');
    expect(models()).toContain('keep fit — быть в форме');
  });
});

describe('recordings', () => {
  it('split into sentences and voices', () => {
    expect(sentences('Hi there. Is it 9.30 already? Yes!')).toEqual(['Hi there.', 'Is it 9.30 already?', 'Yes!']);
    expect(sentences('Ask Mr. Lee. "Now?" 20 people came.')).toEqual(['Ask Mr. Lee.', '"Now?"', '20 people came.']);
    const voices = [{ key: '1', name: 'Microsoft Zira' }, { key: '2', name: 'Microsoft David' }];
    expect([voiceFor('f', voices), voiceFor('m', voices), voiceFor('m', [voices[0]]), voiceFor('f', [])]).toEqual(['1', '2', '1', null]);
  });
  it('the text appears only after every question of the recording is answered', async () => {
    const q = (id) => ({ id, type: 'choice', passage: 'p', q: 'When?', options: ['At nine', 'At ten'], answer: 0, why: 'It opens at nine.' });
    await show(topic([q('q1'), q('q2')], { p: HEARD }));
    await press('Слушать запись');
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    expect(spoken.at(-1)).toEqual(['It opens at nine.', 'device:david']);
    await press('At ten');
    expect(root.textContent).not.toContain('Is the library open?');
    await press('Дальше');
    await press('At nine');
    expect(root.querySelector('.exm-listen__text').textContent).toContain('Is the library open?');
  });
});

describe('tasks on screen', () => {
  it('a sentence is built from pieces', async () => {
    await show(topic([ORDER]));
    for (const w of ['he', 'has', 'already', 'left']) {
      const el = [...root.querySelectorAll('.exm-bank button')].find((b) => b.textContent === w);
      await act(async () => { el.click(); });
    }
    await press('Проверить');
    expect(root.textContent).toContain('Верно');
  });
  it('writing: the model opens after an own text, the checklist gives the result', async () => {
    await show(topic([ESSAY]));
    const field = root.querySelector('textarea');
    expect(root.textContent).not.toContain('Dear Ann');
    await act(async () => { field.value = 'word '.repeat(30); field.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(root.textContent).toContain('Слов: 30');
    await press('Сравнить с образцом');
    expect(root.textContent).toContain('Dear Ann');
    for (const box of root.querySelectorAll('input[type=checkbox]')) await act(async () => { box.click(); });
    await press('Готово');
    expect(root.textContent).toContain('Отмечено 3 из 3');
  });
  it('speaking: the question is heard, the text is shown afterwards', async () => {
    await show(topic([SPEAK]));
    await press('Слушать');
    expect(spoken[0][0]).toBe('What do you do?');
    expect(root.textContent).not.toContain('What do you do?');
    await press('Сравнить с образцом');
    await press('Готово');
    expect(root.textContent).toContain('What do you do?');
    expect(root.textContent).toContain('Отмечено 0 из 3');
  });
});
