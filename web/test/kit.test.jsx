// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { THEMES } from '../src/views/themes/themes.js';
import { GROUPS, optionsOf } from '../src/views/confusing/groups.js';
import { REPHRASE, WRITING } from '../src/views/writing/tasks.js';
import { SCENES } from '../src/views/dialogs/scenes.js';
import { DE_GROUPS, DE_THEMES, DE_WRITING } from '../src/views/german/kit-data.js';
import { writingHints } from '../src/lib/writing-hints.js';
import { germanHints } from '../src/lib/writing-hints-de.js';
import { hasPhrase } from '../src/study/kit/Talk.jsx';
import { sentencesOf, Quiz } from '../src/study/kit/Quiz.jsx';
import { DRILLS } from '../src/lib/drill-bank.js';
import { KINDS } from '../src/lib/slips.js';
import { planDay, comeback, goalById, GOALS } from '../src/lib/route.js';
import { effect, weekReport } from '../src/lib/report.js';
import { label, stageOf } from '../src/lib/immersion.js';
import { settings } from '../src/lib/store.js';

const distinct = (list) => expect([list, new Set(list).size]).toEqual([list, list.length]);

describe('content of the kit', () => {
  it('models of the talks fit their own turns and have no known mistakes', () => {
    for (const [talks, hints] of [[[...THEMES.map((t) => t.talk), ...SCENES], writingHints], [DE_THEMES.map((t) => t.talk), germanHints]]) {
      for (const talk of talks) for (const [says, , need, , model] of talk.turns) {
        expect([says, new RegExp(need, 'i').test(model)]).toEqual([says, true]);
        expect([model, hints(model)]).toEqual([model, []]);
      }
    }
  });
  it('writing models are clean, long enough and use the phrases', () => {
    for (const t of Object.values(WRITING).flat()) {
      expect([t.id, writingHints(t.model, 9)]).toEqual([t.id, []]);
      expect([t.id, t.model.split(/\s+/).length >= t.min]).toEqual([t.id, true]);
      expect([t.id, t.phrases.filter((p) => !hasPhrase(t.model, p))]).toEqual([t.id, []]);
    }
    for (const t of DE_WRITING) {
      expect([t.id, germanHints(t.model, 9)]).toEqual([t.id, []]);
      expect([t.id, t.model.split(/\s+/).length >= t.min]).toEqual([t.id, true]);
    }
    for (const t of DE_THEMES) expect([t.id, germanHints([...t.text.body, t.writing.model, ...t.audio.lines.map((l) => l[1])].join(' '), 9)]).toEqual([t.id, []]);
  });
  it('every task has one right answer among different options', () => {
    for (const g of GROUPS) for (const [q, right] of g.tasks) { expect(q).toContain('___'); const o = optionsOf(g, right); expect([q, o.length > 0]).toEqual([q, true]); distinct([right, ...o]); }
    for (const t of [...DE_GROUPS.flatMap((g) => g.tasks), ...Object.values(DRILLS).flatMap((d) => d.tasks)]) distinct([t.right, ...(t.wrong ?? [])]);
    for (const r of REPHRASE) for (const [, right, ...rest] of r.tasks) distinct([right, ...rest]);
    for (const t of [...THEMES, ...DE_THEMES]) for (const [q, right, ...rest] of [...t.grammar.tasks, ...t.text.qs, ...t.audio.qs]) { expect(q).toBeTruthy(); distinct([right, ...rest]); }
    expect(optionsOf(GROUPS[1], 'borrowed')).toEqual(['lent']);
  });
  it('proofs of the texts are in the texts', () => {
    for (const t of [...THEMES, ...DE_THEMES]) for (const row of t.text.qs) { const proof = row.at(-1); expect([proof, t.text.body.some((p) => p.includes(proof)) || sentencesOf(t.text.body).some((s) => proof.includes(s))]).toEqual([proof, true]); }
  });
  it('every kind of slip leads somewhere', () => { for (const k of Object.keys(KINDS)) expect([k, Boolean(DRILLS[k]) || /spelling|ear/.test(k)]).toEqual([k, true]); });
  it('German slips are found', () => {
    for (const bad of ['Heute ich gehe in die Schule.', 'Ich habe gegangen.', 'Ich kann zu kommen.', 'Er ist größer wie ich.', 'Ich warte für dich.', 'Ich habe 15 Jahre.', 'Die schule ist groß.']) expect([bad, germanHints(bad).length]).toEqual([bad, 1]);
  });
});

describe('route and report', () => {
  it('minutes of the day are kept for every goal', () => {
    for (const g of GOALS) for (const minutes of [5, 20, 60]) { const plan = planDay({ goal: goalById(g.id), minutes }); expect(plan[0].skill).toBe('vocab'); const sum = plan.reduce((n, x) => n + x.minutes, 0); expect([g.id, Math.abs(sum - minutes) <= 3]).toEqual([g.id, true]); }
  });
  it('a long break gives a short lesson', () => {
    const back = comeback(new Map([['2026-12-01', {}]]), '2026-12-28');
    expect(back.first).toBe(true);
    expect(back.part).toBeLessThan(1);
  });
  it('the week and the memory', () => {
    const work = new Map([['2026-12-28', { reading: [100, 600_000] }], ['2026-12-20', { grammar: [10, 1_200_000] }]]);
    const r = weekReport({ work, items: new Map(), slips: { '2026-12-28': { article: 4 } }, log: [], today: '2026-12-28' });
    expect(r).toMatchObject({ days: 1, minutes: 10, before: 20, fell: { id: 'grammar' } });
    expect(r.slips[0]).toMatchObject({ kind: 'article', week: 4 });
    const t = new Date('2026-11-02T10:00').getTime(), day = 86_400_000;
    expect(effect([{ k: 'a', t, r: 3 }, { k: 'a', t: t + 8 * day, r: 1 }, { k: 'a', t: t + 30 * day, r: 3 }], new Map(), '2026-12-28')).toEqual([{ month: '2026-11', started: 1, week: { ok: 0, n: 1 }, late: { ok: 1, n: 1 }, active: 0 }]);
  });
  it('labels in the language of the course', () => {
    const was = settings.value;
    expect(label('Чтение').text).toBe('Чтение');
    settings.value = { ...was, immersion: 'mixed' };
    expect([label('Чтение').text, label('Дальше').text]).toEqual(['Reading', 'Дальше']);
    settings.value = { ...was, immersion: 'en', course: 'de' };
    expect(label('Дальше')).toEqual({ text: 'Weiter', lang: 'de', title: 'Дальше' });
    settings.value = was;
    expect([stageOf('auto', 'A1', 10), stageOf('auto', 'A1', 200), stageOf('auto', 'B2', 0)]).toEqual([0, 1, 2]);
  });
});

describe('Quiz', () => {
  let root;
  afterEach(() => { render(null, root); root.remove(); });
  it('a typed answer is checked by Enter, a wrong one comes back once', async () => {
    root = document.body.appendChild(document.createElement('div'));
    const seen = [];
    await act(() => render(<Quiz tasks={[{ q: 'He ___ home.', type: 'type', right: 'went', why: 'Past.' }]} onDone={(...a) => seen.push(a)} />, root));
    const enter = async (v) => {
      const input = root.querySelector('input');
      if (v) await act(() => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); });
      await act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    };
    await enter('go');
    expect(root.textContent).toContain('Правильно: went');
    await enter();
    expect(root.textContent).toContain('Ещё раз то, что не получилось');
    await enter('went'); await enter();
    expect(seen).toEqual([[0, 1]]);
  });
});
