// Placement test logic (pure, no DOM, no store). Data: data/placement.json (ARCHITECTURE §2.8,
// spec/v3-plan.md §1.6).
//
// Scale: ability θ and item difficulty d live on one 0…12 axis (A1 = 0–1, A1+ = 1–2 … C2+ = 11–12),
// so the band of an item / learner is floor(value). One-parameter (Rasch) model:
//   P(know) = σ(A·(θ − d)),  P(correct meaning check) = g + (1 − g)·P(know)   (g = chance of a lucky guess)
// Stage 1 «Yes/No»: blocks of real words from the band around the current estimate plus pseudowords
//   (≈25 %). A «yes» to a real word has probability fa + (1 − fa)·P(know) where fa is the false-alarm
//   rate measured on the pseudowords (Meara / Huibregtse correction). The next block is drawn from the
//   band that contains the running estimate (adaptive band selection).
// Stage 2 «Meaning checks»: 4 options, items by maximum Fisher information at the current estimate,
//   expected-a-posteriori estimate with the stage-1 result as prior, stop at SE < threshold or at the max.
// Stage 3 (B1+): the same machinery on collocations / phrasal verbs, when the data has them.
// Stage 4 (optional): listening cross-check, reported separately.
// Result: either an internal starting band and model range or insufficient evidence.

import { FINE_LEVELS } from '../../lib/labels.js';
import { dayKey } from '../../lib/date.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const BANDS = 12;
export const SLOPE = 1.2; // logistic slope per band
export const GUESS = 0.2; // floor of a 4-option meaning check (a little under 0.25: «не знаю» is allowed)
const GRID = Array.from({ length: 141 }, (_, i) => -1 + i * 0.1);

export const VARIANTS = {
  quick: {
    id: 'quick',
    yn: { perBlock: 5, pseudoPerBlock: 2, minBlocks: 4, maxBlocks: 4, seStop: 0 },
    mc: { min: 6, max: 10, seStop: 0.6 },
    extra: { max: 0 },
  },
  full: {
    id: 'full',
    yn: { perBlock: 6, pseudoPerBlock: 2, minBlocks: 5, maxBlocks: 9, seStop: 0.55 },
    mc: { min: 12, max: 26, seStop: 0.4 },
    extra: { max: 6, min: 4, from: 4 },
    listen: 6,
  },
};

// ---------------------------------------------------------------- helpers
export function shuffle(list, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const sample = (list, n, rng = Math.random) => shuffle(list, rng).slice(0, Math.max(0, n));

/** First meaning of a Russian translation list: «улучшать; улучшаться» → «улучшать». */
export function firstMeaning(ru) {
  return String(ru ?? '').split(';')[0].trim();
}

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/ё/g, 'е');
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const sig = (x) => 1 / (1 + Math.exp(-x));
const round1 = (x) => Math.round(x * 10) / 10;
export const bandOf = (x) => clamp(Math.floor(Number(x) || 0), 0, BANDS - 1);

/** Rounds a vocabulary estimate for display: tens below 1 000, hundreds above. */
export function roundVocab(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v < 1000) return Math.round(v / 10) * 10;
  return Math.round(v / 100) * 100;
}

/** Corrected recognition score: max(0, (hit − fa) / (1 − fa)). */
export function correctedScore(hit, fa) {
  if (!(fa < 1)) return 0;
  return clamp((hit - Math.max(0, fa)) / (1 - Math.max(0, fa)), 0, 1);
}

// ---------------------------------------------------------------- Rasch model
/** P(the learner knows an item of difficulty d). */
export const pKnow = (theta, d) => sig(SLOPE * (theta - d));

/** Fisher information of an item (difficulty d, floor c) at ability θ. */
export function information(theta, d, c = GUESS) {
  const s = sig(SLOPE * (theta - d));
  const p = c + (1 - c) * s;
  const dp = (1 - c) * SLOPE * s * (1 - s);
  return (dp * dp) / Math.max(1e-9, p * (1 - p));
}

/**
 * Expected-a-posteriori ability estimate.
 *   responses: [{ d, ok, c }]  (c = floor: GUESS for meaning checks, fa for yes/no)
 *   prior: { mean, sd }  → { theta, se }
 */
export function estimate(responses, prior = { mean: 5, sd: 3.5 }) {
  const logw = GRID.map((t) => {
    let l = -((t - prior.mean) ** 2) / (2 * prior.sd * prior.sd);
    for (const r of responses) {
      const c = r.c ?? GUESS;
      const p = clamp(c + (1 - c) * pKnow(t, r.d), 1e-6, 1 - 1e-6);
      l += Math.log(r.ok ? p : 1 - p);
    }
    return l;
  });
  const m = Math.max(...logw);
  const w = logw.map((l) => Math.exp(l - m));
  const z = w.reduce((a, b) => a + b, 0);
  const theta = w.reduce((a, b, i) => a + b * GRID[i], 0) / z;
  const v = w.reduce((a, b, i) => a + b * (GRID[i] - theta) ** 2, 0) / z;
  return { theta, se: Math.sqrt(v) };
}

// ---------------------------------------------------------------- data
const LEVEL_MID = { A1: 1, A2: 3, B1: 5, B2: 7, C1: 9, C2: 11 }; // d at the middle of a level (2 bands)

/**
 * Normalises item rows: every item gets d (data → fine → rank inside its level → level middle), band, fine.
 * Items without a translation can still be used for recognition.
 */
export function normalizeItems(list, { rankWithinLevel = true } = {}) {
  const rows = (Array.isArray(list) ? list : []).filter((it) => it && it.en);
  const byLevel = new Map();
  if (rankWithinLevel) {
    for (const it of rows) {
      if (typeof it.d === 'number' || it.fine || typeof it.rank !== 'number') continue;
      if (!byLevel.has(it.level)) byLevel.set(it.level, []);
      byLevel.get(it.level).push(it);
    }
    for (const arr of byLevel.values()) arr.sort((a, b) => a.rank - b.rank);
  }
  return rows.map((it) => {
    let d;
    const k = LEVELS.indexOf(it.level);
    if (typeof it.d === 'number' && Number.isFinite(it.d)) d = it.d;
    else if (FINE_LEVELS.includes(it.fine)) d = FINE_LEVELS.indexOf(it.fine) + 0.5;
    else if (k >= 0 && byLevel.has(it.level)) {
      const arr = byLevel.get(it.level);
      const pct = arr.length > 1 ? arr.indexOf(it) / (arr.length - 1) : 0.5;
      d = 2 * k + 0.05 + 1.9 * pct;
    } else d = LEVEL_MID[it.level] ?? 5;
    d = clamp(d, 0, BANDS - 0.01);
    const band = bandOf(d);
    return { ...it, d, band, fine: FINE_LEVELS[band] };
  });
}

function wrongMeanings(it) {
  const seen = new Set([norm(firstMeaning(it.ru))]);
  const wrong = [];
  for (const d of it.distractors ?? []) {
    const m = firstMeaning(d);
    if (!m || seen.has(norm(m))) continue;
    seen.add(norm(m));
    wrong.push(m);
    if (wrong.length === 3) break;
  }
  return wrong;
}

const mcReady = (it) => Boolean(firstMeaning(it.ru) && Array.isArray(it.distractors) && wrongMeanings(it).length === 3);

/** Everything the engine needs from placement.json. */
export function buildBank(data) {
  // Repeated rows can land in the same block before usedIds is updated.
  const ids = new Set();
  const seen = new Set();
  const items = normalizeItems(data?.items).filter(({ id, en }) => {
    const key = norm(en);
    if (!id || !key || ids.has(id) || seen.has(key)) return false;
    ids.add(id);
    seen.add(key);
    return true;
  });
  const pseudo = (Array.isArray(data?.pseudo) ? data.pseudo : []).filter((w) => {
    const key = norm(w);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const byBand = Array.from({ length: BANDS }, () => []);
  for (const it of items) byBand[it.band].push(it);
  const extra = [
    ...normalizeItems(data?.colloc, { rankWithinLevel: false }).map((it) => ({ ...it, kind: 'colloc' })),
    ...normalizeItems(data?.phrasal, { rankWithinLevel: false }).map((it) => ({ ...it, kind: 'phrasal' })),
  ].filter(mcReady);
  return { items, byBand, pseudo, extra, mcPool: items.filter(mcReady), hasAudio: false };
}

export function bandCounts(manifest) {
  const f = manifest?.counts?.fine;
  if (f && typeof f === 'object') return FINE_LEVELS.map((b) => Number(f[b]) || 0);
  return FINE_LEVELS.map((_, i) => (Number(manifest?.counts?.[LEVELS[i >> 1]]) || 0) / 2);
}

// ---------------------------------------------------------------- stage 1: yes / no
/** Smoothed false-alarm rate (a few virtual «no» answers keep early blocks from over-reacting). */
export function falseAlarm(answers) {
  const p = answers.filter((a) => a.kind === 'pseudo');
  return (p.filter((a) => a.yes).length + 0.25) / (p.length + 2.5);
}
/** Raw rate for display (0 when no pseudowords were shown). */
export function rawFalseAlarm(answers) {
  const p = answers.filter((a) => a.kind === 'pseudo');
  return p.length ? p.filter((a) => a.yes).length / p.length : 0;
}

function pickNear(bank, band, n, used, rng) {
  const out = [];
  for (let step = 0; out.length < n && step < BANDS; step++) {
    for (const b of step ? [band - step, band + step] : [band]) {
      if (b < 0 || b >= BANDS || out.length >= n) continue;
      const free = bank.byBand[b].filter((it) => !used.has(it.id) && !out.includes(it));
      out.push(...sample(free, n - out.length, rng));
    }
  }
  return out;
}

function fillBlock(s, bank, rng, band) {
  const used = new Set(s.usedIds);
  const real = pickNear(bank, band, s.cfg.perBlock, used, rng);
  const usedP = new Set(s.usedPseudo);
  const ps = sample(bank.pseudo.filter((w) => !usedP.has(w)), s.cfg.pseudoPerBlock, rng);
  const queue = shuffle([
    ...real.map((it) => ({ kind: 'word', id: it.id, en: it.en, d: it.d, band: it.band, block: s.blocks })),
    ...ps.map((en) => ({ kind: 'pseudo', id: null, en, d: null, band: null, block: s.blocks })),
  ], rng);
  return {
    ...s,
    queue,
    usedIds: [...s.usedIds, ...real.map((it) => it.id)],
    usedPseudo: [...s.usedPseudo, ...ps],
    bands: [...s.bands, band],
  };
}

/** Starts stage 1. variant = 'quick' | 'full'. */
export function createYN(bank, { variant = 'full', rng = Math.random, startBand = 4 } = {}) {
  const cfg = VARIANTS[variant].yn;
  const s = {
    variant, cfg, answers: [], queue: [], blocks: 0, usedIds: [], usedPseudo: [], bands: [],
    theta: 5, se: 3.5, done: false,
  };
  const first = fillBlock(s, bank, rng, clamp(startBand, 0, BANDS - 1));
  return first.queue.length ? first : { ...first, done: true };
}

export const ynCurrent = (s) => (s && !s.done ? s.queue[0] ?? null : null);

function ynEstimate(answers) {
  const fa = falseAlarm(answers);
  const rs = answers.filter((a) => a.kind === 'word').map((a) => ({ d: a.d, ok: a.yes, c: fa }));
  return estimate(rs);
}

/** Records a yes/no answer; at the end of a block re-estimates and picks the next band. */
export function ynAnswer(s, bank, yes, rng = Math.random) {
  const item = ynCurrent(s);
  if (!item) return s;
  let n = { ...s, answers: [...s.answers, { ...item, yes: Boolean(yes) }], queue: s.queue.slice(1) };
  if (n.queue.length) return n;
  const est = ynEstimate(n.answers);
  n = { ...n, ...est, blocks: s.blocks + 1 };
  const enough = n.blocks >= n.cfg.maxBlocks || (n.blocks >= n.cfg.minBlocks && est.se < n.cfg.seStop);
  if (enough) return { ...n, done: true };
  const next = fillBlock(n, bank, rng, bandOf(est.theta));
  return next.queue.length ? next : { ...next, done: true };
}

/** { done, total } for the progress bar (total is a forecast while the stage is adaptive). */
export function ynProgress(s) {
  const done = s.answers.length;
  if (s.done) return { done, total: done };
  const per = s.cfg.perBlock + s.cfg.pseudoPerBlock;
  const blocksLeft = Math.max(s.cfg.minBlocks - s.blocks - 1, 0);
  return { done, total: done + s.queue.length + blocksLeft * per };
}

// ---------------------------------------------------------------- stage 2/3: meaning checks
function question(it, rng) {
  const right = firstMeaning(it.ru);
  const wrong = wrongMeanings(it);
  if (!right || wrong.length !== 3) return null;
  const options = shuffle([right, ...wrong], rng);
  return { id: it.id, en: it.en, kind: it.kind ?? 'word', d: it.d, band: it.band, options, answer: options.indexOf(right) };
}

/**
 * Adaptive meaning checks.
 *   createMC(pool, { prior, min, max, seStop, exclude, rng }) → state; mcCurrent(s); mcAnswer(s, correct, rng)
 */
export function createMC(pool, { prior, min, max, seStop, exclude = [], rng = Math.random }) {
  const ex = new Set(exclude);
  const free = pool.filter((it) => !ex.has(it.id));
  const s = {
    pool: free, prior, min, max, seStop, answers: [], used: [], current: null,
    theta: prior.mean, se: prior.sd, done: false,
  };
  return mcPick(s, rng);
}

function mcPick(s, rng) {
  if (s.answers.length >= s.max) return { ...s, current: null, done: true };
  const used = new Set(s.used);
  const ranked = s.pool
    .filter((it) => !used.has(it.id))
    .map((it) => ({ it, info: information(s.theta, it.d) }))
    .sort((a, b) => b.info - a.info)
    .slice(0, 3);
  for (const pick of shuffle(ranked, rng)) {
    const q = question(pick.it, rng);
    if (q) return { ...s, current: q, used: [...s.used, pick.it.id] };
  }
  return { ...s, current: null, done: true };
}

export const mcCurrent = (s) => (s && !s.done ? s.current : null);

export function mcAnswer(s, correct, rng = Math.random) {
  if (!s.current) return s;
  const answers = [...s.answers, { id: s.current.id, kind: s.current.kind, d: s.current.d, band: s.current.band, ok: Boolean(correct) }];
  const est = estimate(answers.map((a) => ({ d: a.d, ok: a.ok, c: GUESS })), s.prior);
  const n = { ...s, answers, ...est };
  if (answers.length >= n.max || (answers.length >= n.min && est.se < n.seStop)) return { ...n, current: null, done: true };
  return mcPick(n, rng);
}

export function mcProgress(s) {
  const done = s.answers.length;
  return { done, total: s.done ? done : Math.max(s.min, done + 1) };
}

/** Prior for stage 2 from stage 1 (yes/no overclaims, so the spread stays wide). */
export const priorFrom = (est, minSd = 1) => ({ mean: est.theta, sd: Math.max(minSd, est.se) });

// ---------------------------------------------------------------- stage 4: listening
/** Questions «hear a word, pick it»: words near the ability with 3 look-alike foils. */
export function buildListening(bank, theta, n, { rng = Math.random, exclude = [] } = {}) {
  const ex = new Set(exclude);
  const single = bank.items.filter((it) => /^[a-z]{3,}$/i.test(it.en));
  const near = single.filter((it) => !ex.has(it.id) && Math.abs(it.d - theta) <= 1.6);
  const out = [];
  for (const it of sample(near, n, rng)) {
    const foils = single
      .filter((f) => f.id !== it.id && norm(f.en) !== norm(it.en) && Math.abs(f.d - it.d) <= 2)
      .map((f) => ({ f, k: Math.abs(f.en.length - it.en.length) + (f.en[0] === it.en[0] ? -1 : 0) + rng() }))
      .sort((a, b) => a.k - b.k)
      .slice(0, 8)
      .map((x) => x.f);
    const pick = sample(foils, 3, rng);
    if (pick.length < 3) continue;
    const options = shuffle([it.en, ...pick.map((f) => f.en)], rng);
    out.push({ id: it.id, en: it.en, options, answer: options.indexOf(it.en), d: it.d });
  }
  return out;
}

// ---------------------------------------------------------------- result
// A narrow posterior can result from hitting a grid boundary. Check the actual
// evidence first. These are conservative operating rules, not calibrated cutoffs.
function inverted(answers, key) {
  const hits = answers.filter((a) => a[key]);
  const misses = answers.filter((a) => !a[key]);
  const mean = (rows) => rows.reduce((sum, a) => sum + a.d, 0) / rows.length;
  return hits.length >= 3 && misses.length >= 3 && mean(hits) - mean(misses) > 1;
}

const FALSE_ALARM_LIMIT = 0.25;
function insufficientReason({ yn, mc, variant, counts, fa, se, theta }) {
  const cfg = VARIANTS[variant];
  const words = yn.answers.filter((a) => a.kind === 'word');
  const pseudo = yn.answers.filter((a) => a.kind === 'pseudo');
  const checks = mc?.answers.filter((a) => a.kind === 'word') ?? [];
  if (fa >= FALSE_ALARM_LIMIT) return 'falseAlarms';
  const ids = new Set([...words, ...checks].map((a) => a.id));
  if (!cfg || !yn.done || !mc?.done || words.length < cfg.yn.minBlocks * cfg.yn.perBlock ||
      pseudo.length < cfg.yn.minBlocks * cfg.yn.pseudoPerBlock ||
      new Set(yn.answers.map((a) => norm(a.en))).size !== yn.answers.length ||
      checks.length < cfg.mc.min || ids.size !== words.length + checks.length ||
      [...words, ...checks].some((a) => !a.id || !Number.isFinite(a.d)) ||
      ![theta, se, yn.theta, mc?.theta].every(Number.isFinite) || se <= 0 ||
      !Array.isArray(counts) || counts.length !== BANDS || !counts.every((n) => Number.isFinite(n) && n > 0)) {
    return 'sample';
  }
  const hits = words.filter((a) => a.yes).length;
  const hitRate = hits / words.length;
  const accuracy = checks.filter((a) => a.ok).length / checks.length;
  if (!hits && !accuracy) return 'unconfirmed';
  if ((hitRate - fa < 0.15 && accuracy >= 0.7) || (hitRate >= 0.85 && accuracy <= 0.5) ||
      Math.abs(yn.theta - mc.theta) > 1.5 || inverted(words, 'yes') || inverted(checks, 'ok')) {
    return 'conflict';
  }
  if (hits < 3 || hitRate - fa < 0.15 || accuracy < 0.5) return 'unconfirmed';
  if (se >= 0.8) return 'spread';
  return null;
}

// For compatibility with stored results. Describes only internal model spread.
export const confidenceOf = (se, fa) => {
  if (!(se > 0 && se < 0.8 && fa >= 0 && fa < FALSE_ALARM_LIMIT)) return 'low';
  return se < 0.45 && fa <= 0.1 ? 'high' : 'medium';
};

/** Share of a band's words known at ability θ (band centre). */
export const bandShare = (theta, band) => pKnow(theta, band + 0.5);

/**
 * Final result.
 *   buildResult({ yn, mc, extra, listening: { n, ok } | null, counts: number[12], variant })
 */
export function buildResult({ yn, mc = null, extra = null, listening = null, counts, variant = yn.variant ?? 'full' }) {
  const last = extra && extra.answers.length ? extra : mc && mc.answers.length ? mc : null;
  const theta = clamp(last ? last.theta : yn.theta, 0, 12);
  const se = last ? last.se : yn.se;
  const fa = rawFalseAlarm(yn.answers);
  const reason = insufficientReason({ yn, mc, variant, counts, fa, se, theta });
  const words = yn.answers.filter((a) => a.kind === 'word');
  const hits = words.filter((a) => a.yes).length;
  const observations = {
    variant, theta, se, fa, reason, sufficient: !reason, warn: Boolean(reason),
    counts: { yn: yn.answers.length, pseudo: yn.answers.filter((a) => a.kind === 'pseudo').length, mc: mc?.answers.length ?? 0, extra: extra?.answers.length ?? 0 },
    mcOk: mc?.answers.filter((a) => a.ok).length ?? 0,
    // Honest «не знаю» almost everywhere: no estimate, but a clear place to start.
    beginner: reason === 'unconfirmed' && fa <= 0.2 && hits <= words.length * 0.3,
    extra: extra?.answers.length ? { n: extra.answers.length, ok: extra.answers.filter((a) => a.ok).length } : null,
    listening: listening?.n ? { n: listening.n, ok: listening.ok } : null,
  };
  if (reason) {
    // Keep latent model diagnostics for offline checks only. No plan, estimated
    // vocabulary, interpolation or level may be inferred from this result.
    return { ...observations, confidence: 'low', level: null, fine: null, band: null, d: null, size: null, range: null, bands: [] };
  }
  const faAdj = falseAlarm(yn.answers);
  const bands = FINE_LEVELS.map((fine, b) => {
    const ynw = yn.answers.filter((a) => a.kind === 'word' && a.band === b);
    const yes = ynw.filter((a) => a.yes).length;
    const corrected = ynw.length ? correctedScore(yes / ynw.length, faAdj) : null;
    const mcs = mc.answers.filter((a) => a.band === b && a.kind === 'word');
    const mcOk = mcs.filter((a) => a.ok).length;
    const model = bandShare(theta, b);
    const nObs = ynw.length + mcs.length;
    const measured = nObs >= 3;
    const obs = nObs ? ((corrected ?? 0) * ynw.length + mcOk) / nObs : 0;
    const share = measured ? (obs * nObs + model * 3) / (nObs + 3) : model;
    return { band: b, fine, n: ynw.length, yes, corrected, mcN: mcs.length, mcOk, share: clamp(share, 0, 1), measured, count: counts[b] };
  });
  const size = bands.reduce((a, r) => a + r.share * r.count, 0);
  // Sensitivity to theta only. Keep the same observed shares and smoothing
  // at both endpoints as at the centre, including near the scale limits.
  const at = (t) => bands.reduce((sum, b) => {
    const weight = b.measured ? 3 / (b.n + b.mcN + 3) : 1;
    const delta = bandShare(clamp(t, 0, BANDS), b.band) - bandShare(theta, b.band);
    return sum + b.count * (b.share + weight * delta);
  }, 0);
  const lo = at(theta - 1.28 * se);
  const hi = at(theta + 1.28 * se);
  const band = bandOf(theta);
  const fine = FINE_LEVELS[band];
  return {
    ...observations,
    d: round1(theta),
    band,
    fine,
    level: LEVELS[band >> 1],
    size: roundVocab(size),
    range: [roundVocab(lo), roundVocab(hi)],
    bands,
    confidence: confidenceOf(se, fa),
  };
}

/** Daily-settings advice from the fine level index. */
export function recommendDaily(band) {
  if (band <= 1) return { fresh: 10, content: ['words'], text: 'Начни с самых частых слов: десяти новых в день хватит, чтобы закрепить основу.' };
  if (band <= 3) return { fresh: 10, content: ['words', 'phrasal'], text: 'По десять новых слов в день: к словам добавятся первые фразовые глаголы, которые встречаются в живой речи.' };
  if (band <= 7) return { fresh: 15, content: ['words', 'phrasal', 'colloc'], text: 'По 15 новых в день и «Всё вместе»: слова, фразовые глаголы и коллокации делают речь естественнее.' };
  return { fresh: 15, content: ['words', 'phrasal', 'colloc'], text: 'По 15 новых в день: редкие слова лучше запоминаются в связке с коллокациями и фразовыми глаголами.' };
}

/** settings.placement value: details plus the legacy keys (level, vocab, date) used by Today and Settings. */
export function toSettingsPlacement(result, now = Date.now(), prev = null) {
  if (!result?.sufficient) return prev;
  const entry = { at: now, variant: result.variant, fine: result.fine, d: result.d, size: result.size, range: result.range };
  const history = [entry, ...(Array.isArray(prev?.history) ? prev.history : [])].slice(0, 10);
  return {
    at: now,
    variant: result.variant,
    fine: result.fine,
    d: result.d,
    size: result.size,
    range: result.range,
    bands: result.bands.map((b) => Math.round(b.share * 100) / 100),
    se: Math.round(result.se * 100) / 100,
    confidence: result.confidence,
    history,
    level: result.level,
    vocab: result.size,
    date: dayKey(new Date(now)),
  };
}
