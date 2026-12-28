// Diagrams of IELTS tasks: the numbers behind them, the drawing, the checks of the data, and the full variants of the CT.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { formatTick, lastLabels, niceTicks, pieArc, wrapLabel, planLabels } from '../src/views/exams/chart-math.js';
import { ExamChart } from '../src/views/exams/ExamChart.jsx';
import { checkChart } from '../../pipeline/src/exams.js';
import { pickVariants } from '../../pipeline/src/exam-bank.js';

const LINE = { kind: 'line', title: 'Visitors', unit: 'thousands', x: ['2000', '2010', '2020'], series: [{ name: 'Museum', values: [10, 20, 30] }, { name: 'Zoo', values: [30, 25, 12] }] };
const PIE = { kind: 'pie', title: 'Energy', unit: '%', pies: [{ title: '1990', slices: [{ name: 'Coal', value: 60 }, { name: 'Gas', value: 40 }] }, { title: '2020', slices: [{ name: 'Coal', value: 25 }, { name: 'Wind', value: 75 }] }] };
const PROCESS = { kind: 'process', title: 'Honey', steps: ['Collect', 'Dry', 'Store', 'Seal'].map((name) => ({ name, text: `${name} it` })) };
const MAP = { kind: 'map', title: 'Village', plans: [{ title: '1990', w: 100, h: 60, shapes: [{ kind: 'green', name: 'Park', x: 0, y: 0, w: 60, h: 40 }, { kind: 'building', name: 'Primary school', x: 80, y: 0, w: 10, h: 10 }] }] };

describe('numbers', () => {
  it('gives round ticks that cover the data', () => {
    expect(niceTicks(30)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(83)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(0.42)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
    expect(niceTicks(95, 100).at(-1)).toBe(100);
    expect(niceTicks(0)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    for (const top of [1, 7, 12, 49, 101, 2600, 8.1e6]) {
      const t = niceTicks(top);
      expect(t.at(-1)).toBeGreaterThanOrEqual(top);
      expect(t.length).toBeLessThanOrEqual(7);
    }
  });
  it('writes numbers short and never cuts a word', () => {
    expect([0.5, 40, 1200, 25_000, 3.4e6, 2e9, 'x'].map(formatTick)).toEqual(['0.5', '40', '1,200', '25K', '3.4M', '2B', 'x']);
    expect(wrapLabel('Fresh fruit and vegetables', 11)).toEqual(['Fresh fruit', 'and', 'vegetables']);
  });
  it('names the ends of the lines only when the names do not touch', () => {
    expect(lastLabels([30, 12], 30, 220)).toHaveLength(2);
    expect(lastLabels([30, 29], 30, 220)).toBeNull();
  });
  it('draws a whole circle for a single share', () => {
    expect(pieArc(100, 100, 94, 0, 1)).toContain('a94,94 0 1,0 188,0');
    expect(pieArc(100, 100, 94, 0, 0.25)).toBe('M100,100L100.00,6.00A94,94 0 0,1 194.00,100.00Z');
  });
});

describe('drawing', () => {
  let root;
  const show = (props) => act(() => render(<ExamChart gloss={false} {...props} />, root));
  const table = () => [...root.querySelectorAll('.xch__numbers tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(560);
    root = document.body.appendChild(document.createElement('div'));
  });
  afterEach(() => { act(() => render(null, root)); root.remove(); vi.restoreAllMocks(); });

  it('lines and columns keep the numbers in a table, for the ear and for the keyboard', () => {
    show({ chart: LINE });
    expect(root.querySelectorAll('.xch__line')).toHaveLength(2);
    expect(table()).toEqual([['Museum', '10', '20', '30'], ['Zoo', '30', '25', '12']]);
    expect(root.querySelector('.xch__title').textContent).toBe('Visitorsthousands');
    for (const kind of ['bar', 'stacked']) { show({ chart: { ...LINE, kind } }); expect(root.querySelectorAll('.xch__bar')).toHaveLength(6); }
  });
  it('one name has one colour in every pie', () => {
    show({ chart: PIE });
    const tones = [...root.querySelectorAll('.xch__pie')].map((p) => [...p.querySelectorAll('g')].map((g) => g.getAttribute('style')));
    expect(tones[0][0]).toBe(tones[1][0]); // coal
    expect(tones[1][1]).not.toBe(tones[0][1]); // wind is not gas
    expect(table()).toEqual([['Coal', '60', '25'], ['Gas', '40', '–'], ['Wind', '–', '75']]);
  });
  it('a name keeps off the shapes drawn over its own', () => {
    const [river, road] = planLabels([{ name: 'River', x: 8, y: 0, w: 10, h: 70 }, { name: 'Main road', x: 0, y: 32, w: 100, h: 6 }], 5);
    expect([river.text, road.text]).toEqual(['River', 'Main road']);
    expect(river.y < 32 * 5 || river.y - 14 > 38 * 5).toBe(true);
    expect(planLabels([{ name: 'River', x: 8, y: 0, w: 10, h: 70 }], 2)[0]).toMatchObject({ text: '1', key: '1' });
    expect(planLabels([{ x: 0, y: 0, w: 9, h: 9 }], 2)).toEqual([null]);
    // a plan with its own numbered places gets letters, so that «1» is never two things
    expect(planLabels([{ name: 'Gate', x: 0, y: 0, w: 9, h: 9 }, { name: '1', x: 20, y: 0, w: 9, h: 9 }], 2).map((l) => l.text)).toEqual(['a', '1']);
  });
  it('a plan lists the names that do not fit in it', () => {
    show({ chart: MAP });
    expect([...root.querySelectorAll('.xch__name')].map((t) => t.textContent)).toEqual(['Park', '1']);
    expect(root.querySelector('.xch__key').textContent).toBe('1 Primary school');
    // the same plan in words, for those who do not see the drawing
    expect(root.querySelector('.visually-hidden[lang=en]').textContent).toContain('Primary school: ');
  });
  it('does not repeat the title above it, but keeps the unit', () => {
    show({ chart: PROCESS, heading: 'Honey' });
    expect([root.querySelector('.xch__title'), root.querySelectorAll('.xch__steps li').length]).toEqual([null, 4]);
    show({ chart: PROCESS });
    expect(root.querySelector('.xch__title').textContent).toBe('Honey');
    show({ chart: LINE, heading: 'Visitors' });
    expect(root.querySelector('.xch__title').textContent).toBe('thousands');
  });
});

describe('checks of the data', () => {
  const errors = (c) => { const out = []; checkChart(c, (m) => out.push(m)); return out; };
  it('accepts good diagrams and names what is wrong in the others', () => {
    for (const c of [LINE, PIE, PROCESS, MAP]) expect(errors(c)).toEqual([]);
    expect(errors({ ...LINE, series: [{ name: 'Museum', values: [1, 2] }] })[0]).toContain('one number');
    expect(errors({ ...LINE, unit: undefined })).toEqual(['unit missing']);
    expect(errors({ ...PIE, pies: [{ title: '1990', slices: [{ name: 'A', value: 60 }, { name: 'B', value: 30 }] }] })[0]).toContain('100%');
    expect(errors({ ...PROCESS, steps: PROCESS.steps.slice(0, 2) })[0]).toContain('4–12');
    expect(errors({ ...MAP, plans: [{ ...MAP.plans[0], w: 80 }] })[0]).toContain('leaves the plan');
    expect(errors({ kind: 'radar' })).toEqual(['unknown kind radar']);
  });
});

describe('full variants of the CT', () => {
  const LEVELS = ['easy', 'medium', 'hard'];
  const sentences = (part) => Array.from({ length: 4 }, (_, k) => ({ part, k, g: { items: Array.from({ length: 10 }, (_, i) => ({ right: `w${(k * 10 + i) % 13}`, level: LEVELS[i % 3] })) } }));
  const texts = (part) => Array.from({ length: 4 }, (_, k) => ({ part, k, g: { title: `${part}${k}`, items: Array.from({ length: 4 }, (_, i) => ({ right: `t${i}`, level: 'easy' })) } }));
  it('never use a task twice and never give one answer twice in a topic', () => {
    const drafts = { a6: [...sentences('a6-5'), ...sentences('a6-6')], 'a1-a4': [...texts('a1-a4-5'), ...texts('a1-a4-6')] };
    const { variants, used } = pickVariants(drafts, [{ topic: 'a1-a4', count: 4 }, { topic: 'a6', count: 3 }], 8);
    expect(variants).toHaveLength(8);
    const keys = variants.flatMap((v) => Object.values(v).flat()).map((x) => `${x.part}:${x.k}:${x.i}`);
    expect([keys.length, new Set(keys).size]).toEqual([8 * 7, 8 * 7]);
    expect([...used.values()].reduce((n, s) => n + s.size, 0)).toBe(keys.length);
    for (const v of variants) {
      expect(new Set(v['a1-a4'].map((x) => `${x.part}:${x.k}`)).size).toBe(1); // one whole text
      expect(new Set(v.a6.map((x) => x.g.items[x.i].right)).size).toBe(3);
    }
  });
  it('says when there are not enough tasks', () => {
    expect(() => pickVariants({ 'a1-a4': texts('a1-a4-5') }, [{ topic: 'a1-a4', count: 4 }], 8)).toThrow('no group for variant 5');
  });
});
