// A careful estimate of the result of a full exam. Pure.
//
// For every row of the exam (A5, B1–B3…) the share of right answers is estimated from tasks met for the first time:
// repeats never count, so solving the same variant again changes nothing. Full variants count fully, a random or a free
// one and the check of a topic 0.8, tasks with the key shown at once 0.4; old answers fade with a half-life of 45 days.
// Rounds of weak skills and of mistakes and checks of one skill do not count: they are made of the learner's worst skills, not of an exam row.
// Rows with few answers lean on the learner's average. The range adds up three doubts: chance within one exam, unknown true shares, and the day itself.
// Weights, half-life and the day effect are assumptions (docs/CT-MODEL.md), not results of a study. The conversion to
// the 100-point scale is approximate, the official table is not public in a form the site could check.
import { scaleScore } from '../model.js';

const DAY = 86_400_000;
const HALF_LIFE = 45;
const WEIGHT = { t: 1, r: 0.8, d: 1, c: 0.8, f: 0.8 };
const OTHER = 0.4;
const CHOSEN = new Set(['w', 'e']); // tasks picked by what the learner does not know
const WHOLE = new Set(['t', 'r', 'f']); // full variants: no answer is a lost point there
const DAY_SPREAD = 0.04; // standard deviation of a whole exam from day to day, share of the maximum
const Z80 = 1.2816;
export const MIN_ANSWERS = 30;

const firstOnly = (answers) => { const seen = new Set(); return answers.filter((e) => { const k = `${e.topic}|${e.id}`; if (seen.has(k)) return false; seen.add(k); return true; }); };

// Said before the key was shown. «Я угадал» stands only under right answers: counted here, it would take the lucky ones
// away and leave the unlucky ones, so such an answer counts as any other.
const guessed = (e) => e.confidence === 1 || e.confidence === 2;

/** { ready: false, answers, need, rows } or { ready, points, lo, hi, max, scaled: {lo, mid, hi}, reliability, variants, rows, why }. */
export function forecastOf(exam, answers, attempts = [], now = Date.now()) {
  const first = firstOnly(answers).filter((e) => e.at <= now && !e.hint && !CHOSEN.has(e.mode) && !e.bySkill);
  const rowsIn = (exam.structure ?? []).filter((r) => r.points > 0 && r.count > 0);
  const max = rowsIn.reduce((n, r) => n + r.points * r.count, 0);
  const data = rowsIn.map((r) => {
    let ok = 0, n = 0, count = 0;
    for (const e of first) {
      if (e.topic !== r.topic) continue;
      if (e.blank && !WHOLE.has(e.mode)) continue;
      const w = (WEIGHT[e.mode] ?? OTHER) * 2 ** (-(now - e.at) / DAY / HALF_LIFE);
      n += w; count++;
      // A guess succeeds in the exam as often as chance allows, whether it did here or not.
      if (!e.blank && guessed(e)) ok += w * (e.options > 1 ? 1 / e.options : 0); else if (e.right) ok += w;
    }
    return { row: r, ok, n, count };
  });
  const used = data.reduce((n, d) => n + d.count, 0);
  const covered = data.filter((d) => d.count >= 2).reduce((n, d) => n + d.row.points * d.row.count, 0) / (max || 1);
  const variants = attempts.filter((a) => a.fresh && a.at <= now);
  if (used < MIN_ANSWERS || covered < 0.6) return { ready: false, answers: used, need: Math.max(0, MIN_ANSWERS - used), covered, rows: data, max };

  // The average over the points of the exam, not over the answers: the plan gives some rows many more tasks than others.
  const met = data.filter((d) => d.n > 0), worth = (d) => d.row.points * d.row.count;
  const pool = met.reduce((s, d) => s + (worth(d) * (d.ok + 0.5)) / (d.n + 1), 0) / met.reduce((s, d) => s + worth(d), 0);
  const STRENGTH = 4;
  let mean = 0, variance = (DAY_SPREAD * max) ** 2;
  const rows = data.map((d) => {
    const a = d.ok + STRENGTH * pool, b = d.n - d.ok + STRENGTH * (1 - pool), p = a / (a + b), unsure = (a * b) / ((a + b) ** 2 * (a + b + 1));
    const pts = d.row.points, c = d.row.count;
    mean += pts * c * p;
    variance += pts ** 2 * c * p * (1 - p) + (pts * c) ** 2 * unsure;
    return { topic: d.row.topic, tasks: d.row.tasks, what: d.row.what, p, lost: pts * c * (1 - p), max: pts * c, answers: d.count };
  });
  // With several variants the learner's own spread is known: it may only widen the range.
  if (variants.length >= 3) {
    const shares = variants.slice(0, 6).map((v) => v.points / v.max), m = shares.reduce((x, y) => x + y, 0) / shares.length;
    variance = Math.max(variance, (shares.reduce((x, y) => x + (y - m) ** 2, 0) / (shares.length - 1)) * max ** 2);
  }
  const spread = Math.max(Z80 * Math.sqrt(variance), max * 0.05);
  const lo = Math.max(0, Math.floor(mean - spread)), hi = Math.min(max, Math.ceil(mean + spread));
  const reliability = variants.length >= 4 ? 'good' : variants.length >= 2 ? 'medium' : variants.length === 1 ? 'low' : 'early';
  const scale = exam.variant?.scale;
  return {
    ready: true, points: mean, lo, hi, max, sd: Math.sqrt(variance), reliability, variants: variants.length, answers: used, rows,
    scaled: scale ? { lo: scaleScore(scale, lo), mid: scaleScore(scale, mean), hi: scaleScore(scale, hi) } : null,
  };
}

export const RELIABILITY = {
  early: { title: 'Предварительная оценка', text: 'Она построена на тренировках, без полных вариантов. Реши вариант, которого ещё не видел.' },
  low: { title: 'Низкая надёжность', text: 'Пока один полный вариант. Нужно хотя бы ещё один.' },
  medium: { title: 'Средняя надёжность', text: 'Несколько полных вариантов. Ещё пара сузит разброс.' },
  good: { title: 'Оценка устойчива', text: 'Она опирается на четыре и больше новых для тебя вариантов.' },
};

/** Primary points that give a score on the approximate scale. */
export function pointsFor(scale, score) {
  if (!scale?.length || score == null) return null;
  for (let p = 0; p <= scale.at(-1)[0]; p++) if (scaleScore(scale, p) >= score) return p;
  return scale.at(-1)[0];
}
/** { need: primary points, gap, inside: the goal lies in the range } */
export function distance(exam, f, target) {
  const need = pointsFor(exam.variant?.scale, target);
  if (need == null || !f?.ready) return null;
  return { need, gap: Math.max(0, Math.round(need - f.points)), inside: need <= f.hi, done: need <= f.lo };
}

/** The same estimate at earlier dates, for the line of change: [{ at, points, lo, hi }]. */
export function forecastHistory(exam, answers, attempts, { days = 90, steps = 9, now = Date.now() } = {}) {
  const out = [];
  for (let i = steps; i >= 0; i--) {
    const at = now - (i * days * DAY) / steps, f = forecastOf(exam, answers, attempts, at);
    if (f.ready) out.push({ at, points: f.points, lo: f.lo, hi: f.hi });
  }
  return out;
}

/**
 * Check of the forecast against later results: for every attempt after the first, was it inside the range given the day
 * before? { n, inside, bias }. Needs at least a few attempts; used for the calibration page of the owner.
 */
export function calibration(exam, answers, attempts) {
  let n = 0, inside = 0, bias = 0;
  for (const a of attempts.filter((x) => x.fresh)) {
    const before = a.at - a.minutes * 60_000 - 1000, f = forecastOf(exam, answers, attempts.filter((x) => x.at < a.at), before);
    if (!f.ready) continue;
    const points = (a.points / a.max) * f.max;
    n++; bias += points - f.points; if (points >= f.lo && points <= f.hi) inside++;
  }
  return { n, inside, bias: n ? bias / n : 0 };
}
