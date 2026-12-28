import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { errorTask, extraWord, formsIn } from '../../pipeline/src/exam-more.js';

const go = { base: 'go', past: 'went', pp: 'gone', ing: 'going', third: 'goes' };
const move = { base: 'move', past: 'moved', pp: 'moved', ing: 'moving', third: 'moves' };
const verbs = new Map([['go', go], ['went', go], ['gone', go], ['goes', go], ['moved', move]]);

it('finds only sure places for a form', () => {
  expect(formsIn('You can go home after the lesson.', verbs)[0]).toMatchObject({ kind: 'modal', form: 'go' });
  expect(formsIn('Open the can go away.', verbs)).toEqual([]);
});
it('a spoiled part becomes right again with its fix', () => {
  const right = 'He was angry with his brother for a week.';
  const t = errorTask(right, 3, 1, ['on'], '');
  expect(t.parts).toHaveLength(5);
  expect(t.parts.map((p, i) => (i === t.answer ? t.fix : p)).join(' ')).toBe(right);
});
it('does not call «was» extra where it fits', () => {
  for (const s of ['He moved to a new flat near the park.', 'She moved quickly along the narrow street.']) expect(extraWord(s, verbs)?.answers).not.toEqual(['was']);
});
it('the added sets are whole and do not repeat a question', () => {
  for (const t of ['a6', 'a7-a8', 'b1-b3', 'b9-b18']) {
    const bank = JSON.parse(readFileSync(`../content/exams/ct/bank/${t}--more.json`, 'utf8'));
    const items = bank.sets.flatMap((s) => s.items);
    expect(items.length).toBeGreaterThan(100);
    expect(new Set(items.map((i) => i.parts?.join(' ') ?? i.q)).size).toBe(items.length);
    for (const i of items) {
      expect(i.why).toBeTruthy();
      if (i.type === 'choice') { expect(new Set(i.options).size).toBe(4); expect(i.options[i.answer]).toBeTruthy(); }
      if (i.type === 'error') expect(i.parts[i.answer]).not.toBe(i.fix);
      if (i.type === 'write') expect(i.answers).toHaveLength(1);
    }
  }
});
