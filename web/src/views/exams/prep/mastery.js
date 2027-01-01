// How well a skill is known, with the doubt that belongs to it. Pure.
//
// The knowledge p of a skill (0…1) is not a number but a distribution over a grid, updated by Bayes after every answer:
//   P(right | p) = g + (1 − g − slip) · p^k
//   g     the chance to hit without knowing: 1/number of options; 0.02 for a typed answer. A right answer the learner
//         calls a guess, or one given after a hint, gets a high g: it says little.
//   slip  0.04: a wrong key press by someone who knows.
//   k     difficulty: an easy task is solved by many (0.7), a hard one by few (1.5).
// A repeated task counts for less (it may be remembered), so does an answer faster than two seconds. Between the
// answers and until today the distribution drifts back to the prior with a half-life of 60 days: what was not practised
// for long becomes uncertain, not «forgotten».
// g, slip, k and the half-life are assumptions of the model, chosen by sense and checked on simulated learners
// (web/test/exam-prep-model.test.js). They are not measured on real exam results. See docs/CT-MODEL.md.
import { dayKey } from '../../../lib/date.js';
import { SKILLS, parentOf, skillOf } from './skills.js';

const DAY = 86_400_000;
const GRID = Array.from({ length: 21 }, (_, i) => (i + 0.5) / 21);
const SLIP = 0.04;
export const HALF_LIFE = 60;
const POWER = { 1: 0.7, 2: 1, 3: 1.5, 4: 2 };
const norm = (w) => { const s = w.reduce((a, b) => a + b, 0) || 1; return w.map((x) => x / s); };
const PRIOR = norm(GRID.map((p) => p * (1 - p) + 0.06)); // wide, centred at a half

/** Chance to be right without knowing. */
export function guessChance(e) {
  const base = e.options > 1 ? 1 / e.options : 0.02;
  if (!e.right) return base;
  if (e.guess || e.confidence === 1 || e.confidence === 2) return Math.max(0.85, base);
  if (e.hint) return Math.max(0.6, base);
  return base;
}
const likelihood = (e, p) => {
  const g = guessChance(e), hit = g + (1 - g - SLIP) * p ** (POWER[e.level] ?? 1);
  return e.right ? hit : 1 - hit;
};

/** How much one answer may say: 1 for a new task. */
export function weightOf(e, before) {
  let w = 1;
  if (before) w = e.at - before > 14 * DAY ? 0.5 : 0.2;
  if (e.options && e.seconds > 0 && e.seconds < 2) w *= 0.5;
  return w;
}

const drift = (w, days) => {
  if (days <= 0) return w;
  const keep = 2 ** (-days / HALF_LIFE);
  return norm(w.map((x, i) => x ** keep * PRIOR[i] ** (1 - keep)));
};
const quantile = (w, q) => { let s = 0; for (let i = 0; i < w.length; i++) { s += w[i]; if (s >= q) return GRID[i]; } return 1; };

const blank = () => ({ w: PRIOR, at: 0, n: 0, right: 0, items: new Set(), days: new Set(), evidence: 0 });
function update(s, e, weight) {
  const days = s.at ? (e.at - s.at) / DAY : 0;
  const w = drift(s.w, days);
  s.w = norm(w.map((x, i) => x * likelihood(e, GRID[i]) ** weight));
  s.evidence = s.evidence * 2 ** (-Math.max(0, days) / HALF_LIFE) + weight * (e.right ? 1 - Math.min(0.8, guessChance(e)) + 0.2 : 1);
  s.at = e.at; s.n++; if (e.right) s.right++;
  s.items.add(`${e.topic}|${e.id}`); s.days.add(dayKey(new Date(e.at)));
}

/** States in words: what we may say about a skill. */
export const STATES = {
  none: { title: 'Нет данных', text: 'Ответов пока слишком мало' },
  unsure: { title: 'Пока неясно', text: 'Ответы противоречат друг другу' },
  weak: { title: 'Слабо', text: 'Чаще ошибки, чем верные ответы' },
  mid: { title: 'Нестабильно', text: 'Получается, но не всегда' },
  strong: { title: 'Уверенно', text: 'Верно в разных заданиях и в разные дни' },
};

function view(id, s, now) {
  const w = drift(s.w, s.at ? (now - s.at) / DAY : 0);
  const evidence = s.evidence * 2 ** (-Math.max(0, s.at ? (now - s.at) / DAY : 0) / HALF_LIFE);
  const mean = w.reduce((a, x, i) => a + x * GRID[i], 0), lo = quantile(w, 0.1), hi = quantile(w, 0.9);
  let state;
  if (s.items.size < 3 || evidence < 2.5) state = 'none';
  else if (mean >= 0.78 && lo >= 0.58 && s.items.size >= 6 && s.days.size >= 2) state = 'strong';
  else if (mean < 0.52 && hi < 0.82) state = 'weak';
  else if (hi - lo > 0.5) state = 'unsure';
  else state = 'mid';
  return { id, mean, lo, hi, n: s.n, right: s.right, items: s.items.size, days: s.days.size, evidence, last: s.at || null, state };
}

function replay(answers, keysOf, now) {
  const map = new Map(), seen = new Map();
  for (const e of answers) {
    if (e.at > now) continue;
    const key = `${e.topic}|${e.id}`, before = seen.get(key) ?? 0;
    const weight = weightOf(e, before);
    for (const [id, share] of keysOf(e)) {
      if (!map.has(id)) map.set(id, blank());
      update(map.get(id), e, weight * share);
    }
    seen.set(key, e.at);
  }
  return new Map([...map].map(([id, s]) => [id, view(id, s, now)]));
}

/** The main skill takes the whole answer, the others and the skill above a half. */
function skillShares(e) {
  const out = new Map();
  e.skills.forEach((id, i) => {
    if (!skillOf(id)) return;
    out.set(id, Math.max(out.get(id) ?? 0, i ? 0.5 : 1));
    const up = parentOf(id);
    if (up && !out.has(up)) out.set(up, 0.5);
  });
  return out;
}

/** Map «skill» -> { mean, lo, hi, n, items, days, evidence, last, state }. Blank answers are not evidence of a skill: there may have been no time. */
export const skillStates = (answers, now = Date.now()) => replay(answers.filter((e) => !e.blank), skillShares, now);
/** The same for the kinds of tasks (topics of the exam). */
export const topicMastery = (answers, now = Date.now()) => replay(answers.filter((e) => !e.blank), (e) => [[e.topic, 1]], now);

/** Skills worth work, the weakest first: known to be weak, unstable, then unclear. `weight(id)`: importance in the exam. */
export function weakSkillsOf(states, weight = () => 1) {
  const need = { weak: 1, mid: 0.6, unsure: 0.5 };
  return [...states.values()].filter((s) => need[s.state]).map((s) => ({ ...s, score: need[s.state] * (1 - s.mean) * weight(s.id) }))
    .filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

const share = (list) => (list.length ? list.filter((e) => e.right).length / list.length : null);
const median = (list) => { if (!list.length) return null; const a = [...list].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };

/**
 * Other sides of readiness: speed (median seconds), retention (right a week or more after the last answer on the same
 * skill), stability (spread of the daily results), confidence. Each has `n`; the page shows nothing while n is small.
 */
export function habits(answers) {
  const real = answers.filter((e) => !e.blank), last = new Map(), later = [], byDay = new Map();
  for (const e of real) {
    const id = e.skills[0] ?? e.topic, before = last.get(id);
    if (before && e.at - before >= 7 * DAY) later.push(e);
    last.set(id, e.at);
    const d = dayKey(new Date(e.at));
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(e);
  }
  const daily = [...byDay.values()].filter((l) => l.length >= 8).map(share);
  const mid = daily.reduce((a, b) => a + b, 0) / (daily.length || 1);
  const asked = real.filter((e) => e.confidence >= 3);
  const sure = asked.filter((e) => e.confidence >= 4);
  return {
    speed: { n: real.filter((e) => e.seconds >= 2).length, seconds: median(real.filter((e) => e.seconds >= 2).map((e) => e.seconds)) },
    retention: { n: later.length, right: share(later) },
    stability: { n: daily.length, spread: daily.length ? Math.sqrt(daily.reduce((a, x) => a + (x - mid) ** 2, 0) / daily.length) : null },
    confidence: { n: sure.length, right: share(sure), doubt: asked.filter((e) => e.confidence === 3).length, doubtRight: share(asked.filter((e) => e.confidence === 3)) },
  };
}

/** Share of right answers by steps of `step` days back from now: [{ from, to, n, right }], the oldest first; without repeats of a task. */
export function dynamics(answers, { days = 30, step = Math.max(1, Math.round(days / 10)), now = Date.now() } = {}) {
  const seen = new Set(), first = answers.filter((e) => { const k = `${e.topic}|${e.id}`; if (e.blank || seen.has(k)) return false; seen.add(k); return true; });
  const out = [];
  for (let back = days; back > 0; back -= step) {
    const from = now - back * DAY, to = now - Math.max(0, back - step) * DAY, list = first.filter((e) => e.at >= from && e.at < to);
    out.push({ from, to, n: list.length, right: share(list) });
  }
  return out;
}
export const allSkills = SKILLS;
