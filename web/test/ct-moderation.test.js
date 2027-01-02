import { expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { applyCtReview } from '../../pipeline/src/exam-bank.js';

const root = '../content/exams/ct/';
const read = path => JSON.parse(readFileSync(root + path, 'utf8'));

it('preserves reviewed CT keys, numbering, and primary score in every mock', () => {
  const files = readdirSync(root + 'tests/').filter(f => f.endsWith('.json'));
  expect(files.length).toBeGreaterThanOrEqual(30);
  for (const file of files) {
    const test = read('tests/' + file);
    expect(applyCtReview(structuredClone(test))).toEqual(test);
    const items = test.sections.flatMap(s => s.items);
    expect(items).toHaveLength(40);
    expect(items.reduce((sum, it) => sum + it.points, 0)).toBe(62);
    items.forEach((item, i) => {
      expect(item.no).toBe(i < 18 ? 'A' + (i + 1) : 'B' + (i - 17));
      if (i < 18) {
        const choices = item.type === 'error' ? item.parts : item.options;
        if (item.type === 'choice') expect(new Set(choices).size).toBe(choices.length);
        expect(choices[item.answer]).toBeTruthy();
      } else expect(item.answers[0]).toBeTruthy();
    });
  }
});

it('shows the exact corrected sentence after removing one inserted word', () => {
  for (const set of read('bank/b9-b18--more.json').sets) {
    expect(set.instruction).toContain('принадлежит');
    for (const item of set.items) {
      const [word] = item.answers;
      const tokens = item.q.split(' ');
      expect(tokens.filter(t => t === word)).toHaveLength(1);
      expect(item.why).toContain('*' + tokens.filter(t => t !== word).join(' ') + '*');
    }
  }
});

// Exercise the same manifest + editorial overlay that students actually receive.
it('publishes the full CT mock catalogue with diagnostic skills and distractor feedback', () => {
  const data = file => JSON.parse(readFileSync('public/data/' + file, 'utf8'));
  const index = data(data('manifest.json').files.exams);
  const ct = index.exams.find(e => e.id === 'ct');
  expect(ct.tests.map(t => t.id)).toEqual(read('exam.json').tests);
  const missing = [];
  for (const test of ct.tests) {
    const mock = data(test.file);
    expect(mock.id).toBe(test.id);
    const items = mock.sections.flatMap(s => s.items);
    expect(items).toHaveLength(40);
    for (const item of items) {
      const where = mock.id + '/' + item.no;
      if (!item.sk?.length || !item.why?.trim()) missing.push(where);
      if (item.type === 'choice') {
        item.options.forEach((_, i) => {
          if (i !== item.answer && !item.whyNot?.[i]?.trim()) missing.push(where + '/' + i);
        });
      }
    }
  }
  expect(missing).toEqual([]);
});
