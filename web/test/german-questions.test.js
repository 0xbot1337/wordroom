import { beforeAll, expect, it } from 'vitest';
import { germanPromptReview } from './germanPromptReview.js';
import { levels, loadWords, label } from '../src/views/german/lex.js';
import { normalize } from '../src/lib/normalize.js';
import { answerError, eligible, evaluate, question, wordIndex } from '../src/views/german/questions.js';
import { placementPlan, placementQuestion, placementResult } from '../src/views/german/placement.js';

let index;
const task = (id, kind, familiar) => question(index.byId.get(id), kind, index, familiar);
beforeAll(async () => { index = wordIndex(await loadWords()); });

it('draws two disjoint contextual tests with each part of speech represented at every level', () => {
  const first = placementPlan(index);
  const second = placementPlan(index, levels, new Set(first.map(w => w.id)));
  expect(new Set([...first, ...second].map(w => w.id)).size).toBe(60);
  for (const list of [first, second]) {
    for (const level of levels) {
      expect(list.filter(w => w.level === level).map(w => w.p).sort()).toEqual(['adj', 'noun', 'noun', 'phrase', 'verb']);
    }
    for (const w of list) {
      const q = placementQuestion(w);
      expect(q.example).toBeTruthy();
      expect(new Set(q.choices).size).toBe(4);
      expect(q.choices.filter(choice => evaluate(q, choice).ok)).toEqual(q.answers);
    }
  }
});

it.each([
  [[3,5,5,5,5,5], 'C1', 'C2', ['C1','C2'], ['C1','C2','A1']],
  [[5,5,5,5,5,0], 'C1', 'C1', ['B2','C1'], ['C1','C2']],
  [[5,5,5,5,5,5], 'C1', 'C2', ['C1','C2'], ['C1','C2']],
  [[0,0,0,0,0,0], null, undefined, undefined, ['A1','A2']],
  [[0,0,0,0,0,5], null, undefined, undefined, ['A1','A2','C2']],
])('uses all six bands in profile %j and checks new items at the boundary', (counts, start, supported, range, probes) => {
  const words = placementPlan(index);
  const marks = counts.flatMap(n => Array.from({ length: 5 }, (_, i) => i < n));
  const result = placementResult(words, marks);
  expect(result.start).toBe(start);
  expect(result.supported).toBe(supported);
  expect(result.range).toEqual(range);
  expect(result.probes).toEqual(probes);
  const more = placementPlan(index, result.probes, new Set(words.map(w => w.id)));
  const refined = placementResult([...words, ...more], [...marks, ...more.map(() => true)]);
  expect(refined.rows.map(r => r.total)).toEqual(levels.map(l => probes.includes(l) ? 10 : 5));
  if (counts[5] === 5 && counts[4] === 5) expect(refined.start).toBe('C2');
  if (counts[5] === 0) expect(refined.start).not.toBe('C2');
  expect(placementResult(words, marks.slice(1)).start).toBeNull();
});

it('checks all 271 original prompt groups and new cross-level collisions without inferring synonyms', () => {
  expect(germanPromptReview).toHaveLength(271);
  expect(germanPromptReview.flatMap(g => g.ids)).toHaveLength(554);
  for (const group of germanPromptReview) {
    expect(group.status).toBe('На вычитку');
    for (const id of group.ids) {
      expect(index.byId.has(id), id).toBe(true);
      const q = task(id, 'spell');
      if (!q) continue;
      for (const other of group.ids) {
        const second = task(other, 'spell');
        if (second && normalize(second.prompt) === normalize(q.prompt)) {
          expect(evaluate(q, second.answers[0])?.ok, id + ' / ' + other).toBe(true);
        }
      }
    }
  }
  const clues = new Map();
  for (const w of index.words) {
    const q = question(w, 'spell', index);
    if (!q) continue;
    const clue = normalize(q.prompt);
    if (clues.has(clue)) expect(evaluate(q, clues.get(clue)).ok, w.id).toBe(true);
    clues.set(clue, w.w);
  }
  expect(task('kriegen:verb', 'spell')).toBeNull();
  expect(task('erhalten:verb', 'reverse')).toBeNull();
  const withdrawn = { ...index.byId.get('Kiesel:noun'), ru: 'кремень' };
  expect(eligible(withdrawn, 'translate', wordIndex([withdrawn]))).toBe(false);
});

it('separates lemma and inflected form, accepts alternate adverbs and rejects malformed submissions before rating', () => {
  for (const [id, answer, wrong] of [
    ['kennen:verb','kenne','weiß'], ['wissen:verb','weiß','kenne'],
    ['wann:adv','Wann','wenn'], ['wenn:conj','wenn','wann'], ['einladen:verb','lade ein','lud ein'],
  ]) {
    const word = index.byId.get(id);
    // Unsupported senses in legacy packs stay disabled. Exercise the inflection with a reviewed fixture.
    let q = task(id, 'context');
    if (id === 'einladen:verb' && !q) {
      expect(index.safe.has(id)).toBe(false);
      const reviewed = {...word, ru:'приглашать', en:'invite', ex:'Ich lade dich ein.'};
      q = question(reviewed, 'context', wordIndex([reviewed]));
    }
    expect(q.prompt).toContain('___');
    expect(evaluate(q, answer + '.').ok).toBe(true);
    expect(evaluate(q, wrong).ok).toBe(false);
  }
  for (const kind of ['spell', 'context']) {
    expect(evaluate(task('bereits:adv', kind), ' Schon! ')).toMatchObject({ ok: true, alternate: 'schon' });
    expect(evaluate(task('schon:adv', kind), 'bereits')).toMatchObject({ ok: true });
  }
  const plural = task('Bank:noun', 'plural');
  expect(evaluate(plural, 'Ba\u0308nke').ok).toBe(true);
  for (const input of ['', ' ', 'скамейки', 'die Bänke', 'Bänke, Banken', 'Bänke Banken']) {
    expect(answerError(plural, input)).toBeTruthy();
    expect(evaluate(plural, input)).toBeNull();
  }
  expect(evaluate(plural, null).ok).toBe(false);
  expect(evaluate(plural, 'Banken').ok).toBe(false);
  expect(eligible(index.byId.get('Rat:noun'), 'plural', index)).toBe(false);
});

it('keeps German options equally familiar, in-band and grammatically comparable, or declines the choice', () => {
  const seen = new Set(['Haus:noun','Stadt:noun','Hund:noun','Brot:noun','Kind:noun','Katze:noun']);
  const labels = new Set([...seen].map(id => label(index.byId.get(id))));
  expect(task('Haus:noun','reverse', new Set(['Haus:noun']))).toBeNull();
  for (let i = 0; i < 10; i++) {
    const known = task('Haus:noun','reverse',seen);
    expect(new Set(known.choices).size).toBe(4);
    expect(known.choices.every(x => labels.has(x))).toBe(true);
    const fresh = task('Mutter:noun','reverse',seen);
    expect(fresh.choices.some(x => labels.has(x))).toBe(false);
    const ich = task('ich:pron','translate');
    expect(ich.choices).toContain('я');
    expect(ich.choices.every(x => x.length <= 4)).toBe(true);
  }
});
