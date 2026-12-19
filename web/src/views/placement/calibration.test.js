// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { forms, tasks } from '../../../../spec/calibration-en-material.mjs';
import { proportion, report, scorePerson, sheet, template } from '../../../../spec/calibration-en.mjs';

const pilot = () => ({ ...template(), date: '2026-12-19', bank: 'synthetic' });
const person = (id, fields) => ({ ...template().participants[0], id, ...fields });
const key = (form) => forms[form].map(([, , position]) => position);

describe('EN pilot material', () => {
  it('uses distinct targets outside the placement bank, balanced keys and four options', () => {
    const load = (name) => JSON.parse(readFileSync(resolve('public/data', name), 'utf8'));
    const bank = load(load('manifest.json').files.placement);
    const used = new Set([...bank.items, ...bank.colloc, ...bank.phrasal].map((item) => item.en.toLowerCase()));
    for (const [id, rows] of Object.entries(forms)) {
      expect(rows).toHaveLength(18);
      const handout = sheet(id);
      for (const [text, choices, position] of rows) {
        const word = text.match(/\[([a-z]+)\]/)[1];
        expect(used.has(word), word).toBe(false);
        used.add(word);
        expect(handout).toContain(text);
        expect(new Set(choices).size).toBe(4);
        expect([1, 2, 3, 4]).toContain(position);
      }
      for (let i = 1; i <= 4; i++) expect([4, 5]).toContain(key(id).filter((k) => k === i).length);
    }
    expect(tasks).toHaveLength(6);
    for (const [text, , , reading, use] of tasks) {
      expect(sheet('tasks')).toContain(text);
      for (const note of [reading, use]) {
        expect(sheet('tasks')).not.toContain(note);
        expect(sheet('key')).toContain(note);
      }
    }
  });

  it('distinguishes unanswered, explicit unknown and correct answers', () => {
    const row = person('P1', { A: key('A'), B: key('B'), reading: [1, 0, 1, 1, 0, 0] });
    row.A[0] = 0;
    row.B[1] = null;
    expect(scorePerson(row)).toMatchObject({
      A: { answered: 18, total: 17 }, B: { answered: 17, points: 17, total: null },
      reading: { total: 3 }, use: { answered: 0, total: null },
    });
  });
});

describe('EN pilot report', () => {
  it('keeps abstentions visible and uses complete pairs only', () => {
    const data = pilot();
    data.participants = [
      person('P1', { placement: 'B1', teacher: 'B1', second: 'B2', A: key('A'), B: key('B') }),
      person('P2', { placement: 'B1', teacher: 'B2', order: 'BA', A: key('A'), B: Array(18).fill(0) }),
      person('P3', { placement: 'C2', teacher: 'A2', A: key('A'), device: 'desktop' }),
      person('P4', { placement: 'insufficient', teacher: 'A1' }),
      person('P5', { placement: null, teacher: 'A2' }),
      person('P6', { placement: 'B2', teacher: null }),
    ];
    const r = report(data);
    expect(r.overall).toMatchObject({
      n: 6, missingPlacement: 1, insufficient: { k: 1, n: 5 }, exact: { k: 1, n: 3 },
      withinOne: { k: 2, n: 3 }, withinOneIncludingInsufficient: { k: 2, n: 4 },
      teacherAgreement: { k: 0, n: 1 },
      parallel: { meanBminusA: -9, meanAbsGap: 9, withinTwoPoints: { k: 1, n: 2 } },
    });
    expect(r.confusion.B2.B1).toBe(1);
    expect(r.confusion.A1.insufficient).toBe(1);
    expect(r.byPlacement.B1.marks.A).toEqual({ n: 2, mean: 18 });
    expect(r.byOrder.BA.n).toBe(1);
    expect(r.byDevice.desktop.n).toBe(1);
    expect(JSON.stringify(r)).not.toContain('P1');
  });
  it('reports Wilson intervals including zero, perfect and missing denominators', () => {
    const [low, high] = proportion(5, 10).wilson95;
    expect(low).toBeCloseTo(0.23659, 5);
    expect(high).toBeCloseTo(0.76341, 5);
    expect(proportion(0, 1).wilson95[1]).toBeCloseTo(0.79345, 5);
    expect(proportion(1, 1).wilson95[0]).toBeCloseTo(0.20655, 5);
    expect(report(pilot()).overall.exact).toEqual({ k: 0, n: 0, rate: null, wilson95: null });
  });
  it('rejects duplicate IDs, invalid grades, undocumented labels and truncated sheets', () => {
    const data = pilot();
    expect(() => report({ ...data, participants: [...data.participants, ...data.participants] })).toThrow(/id/);
    for (const invalid of [{ A: [] }, { B: Array(18).fill(5) }, { use: Array(6).fill('1') }, { teacher: 'C2+' }, { placement: '' }]) {
      expect(() => report({ ...data, participants: [person('P1', invalid)] })).toThrow();
    }
  });
  it('runs the CLI on synthetic JSON via stdin', () => {
    const cli = resolve('../spec/calibration-en.mjs');
    const data = pilot();
    data.participants[0].placement = 'insufficient';
    const result = execFileSync(process.execPath, [cli, 'score', '-'], { input: JSON.stringify(data), encoding: 'utf8' });
    expect(JSON.parse(result)).toEqual(report(data));
  });
});
