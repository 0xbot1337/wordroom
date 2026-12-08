// Placement test logic (pure, no DOM, no store). Data: data/placement.json (ARCHITECTURE §2.8).
//
// Stage 1 — yes/no «Знаю это слово»: 10 real words per level A1–C2 (one block per level, in level
// order) with 12 pseudo-words spread over the blocks. Adaptive: after each block its corrected
// score is computed; when two consecutive blocks score < 30 % the remaining levels are skipped.
// Stage 2 — verification: for up to 3 «знаю» words per level the learner picks the Russian
// translation out of 4. A wrong answer means the word is not known.
// Score per level = max(0, (hit − fa) / (1 − fa)) × verification accuracy, where fa is the share
// of pseudo-words answered «знаю». Level = highest level with score ≥ 0.6 whose lower levels are all
// ≥ 0.5. Vocabulary ≈ Σ(level size × score) with sizes from manifest.counts.
//
// The verification accuracy is the share of checked «знаю» words that were really known; it is
// applied once (as a multiplier), so a wrong answer is not counted twice.

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const DEFAULTS = Object.freeze({
  perLevel: 10, // real words per level in stage 1
  pseudo: 12, // pseudo-words in stage 1
  verifyPerLevel: 3, // stage 2 questions per level
  stopBelow: 0.3, // a block scoring below this counts towards early stop
  stopRun: 2, // … this many consecutive blocks → stop
  pass: 0.6, // level reached
  floor: 0.5, // every lower level must be at least this
  warnFa: 0.25, // pseudo-word «знаю» rate that triggers the warning
});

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
const clamp01 = (x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/** Corrected recognition score: max(0, (hit − fa) / (1 − fa)). */
export function correctedScore(hit, fa) {
  if (!(fa < 1)) return 0;
  return clamp01((hit - Math.max(0, fa)) / (1 - Math.max(0, fa)));
}

/** Rounds a vocabulary estimate for display: tens below 1 000, hundreds above. */
export function roundVocab(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v < 1000) return Math.round(v / 10) * 10;
  return Math.round(v / 100) * 100;
}

// ---------------------------------------------------------------- stage 1
/**
 * Builds a fresh test.
 *   createTest(placementJson, { rng, levels, perLevel, pseudo }) → state
 * Words without a translation are never used; words with 3 distractors are preferred (they can be
 * verified). A pseudo-word that happens to equal a real headword is dropped.
 */
export function createTest(data, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const rng = opts.rng ?? Math.random;
  const levels = opts.levels ?? LEVELS;
  const items = Array.isArray(data?.items) ? data.items : [];
  const real = new Set(items.map((it) => norm(it.en)));
  const seen = new Set();
  const blocks = [];
  for (const level of levels) {
    const pool = items.filter((it) => it && it.level === level && it.en && it.ru && !seen.has(norm(it.en)));
    const good = pool.filter((it) => Array.isArray(it.distractors) && it.distractors.length >= 3);
    let picked = sample(good, o.perLevel, rng);
    if (picked.length < o.perLevel) {
      const rest = pool.filter((it) => !picked.includes(it));
      picked = picked.concat(sample(rest, o.perLevel - picked.length, rng));
    }
    picked.forEach((it) => seen.add(norm(it.en)));
    if (picked.length) blocks.push({ level, items: picked.map((it) => ({ kind: 'word', id: it.id, en: it.en, level })) });
  }
  const pseudoPool = [...new Set((Array.isArray(data?.pseudo) ? data.pseudo : []).filter((w) => w && !real.has(norm(w))))];
  const pseudo = sample(pseudoPool, o.pseudo, rng);
  pseudo.forEach((en, i) => {
    if (!blocks.length) return;
    blocks[i % blocks.length].items.push({ kind: 'pseudo', id: null, en, level: null });
  });
  for (const b of blocks) b.items = shuffle(b.items, rng);
  return { blocks, block: 0, pos: 0, answers: [], blockScores: {}, stoppedAfter: null, done: blocks.length === 0, opts: o };
}

/** Current stage-1 item or null when stage 1 is over. */
export function currentItem(state) {
  if (!state || state.done) return null;
  return state.blocks[state.block]?.items[state.pos] ?? null;
}

/** Pseudo-word «знаю» rate among the answers so far (0 when none shown). */
export function falseAlarmRate(answers) {
  const p = answers.filter((a) => a.kind === 'pseudo');
  if (!p.length) return 0;
  return p.filter((a) => a.yes).length / p.length;
}

function hitRate(answers, level) {
  const w = answers.filter((a) => a.kind === 'word' && a.level === level);
  return { n: w.length, yes: w.filter((a) => a.yes).length };
}

/**
 * Records a yes/no answer for the current item and moves on. Returns a new state.
 * At the end of a block it checks the early-stop rule.
 */
export function answerItem(state, yes) {
  const item = currentItem(state);
  if (!item) return state;
  const answers = [...state.answers, { ...item, yes: Boolean(yes) }];
  let { block, pos, stoppedAfter, done } = state;
  const blockScores = { ...state.blockScores };
  pos += 1;
  const b = state.blocks[block];
  if (pos >= b.items.length) {
    const fa = falseAlarmRate(answers);
    const { n, yes: y } = hitRate(answers, b.level);
    blockScores[b.level] = correctedScore(n ? y / n : 0, fa);
    const run = state.blocks.slice(Math.max(0, block - state.opts.stopRun + 1), block + 1);
    const low = run.length >= state.opts.stopRun && run.every((x) => (blockScores[x.level] ?? 1) < state.opts.stopBelow);
    block += 1;
    pos = 0;
    if (low && block < state.blocks.length) {
      stoppedAfter = b.level;
      done = true;
    } else if (block >= state.blocks.length) {
      done = true;
    }
  }
  return { ...state, answers, block, pos, blockScores, stoppedAfter, done };
}

/** Stage-1 progress: { done, total } where total shrinks when the test stops early. */
export function stageProgress(state) {
  const answered = state.answers.length;
  if (state.done) return { done: answered, total: answered };
  let left = 0;
  for (let i = state.block; i < state.blocks.length; i++) left += state.blocks[i].items.length;
  return { done: answered, total: answered + left - state.pos };
}

/** Levels the learner actually saw in stage 1. */
export function testedLevels(state) {
  return state.blocks.filter((b) => state.answers.some((a) => a.kind === 'word' && a.level === b.level)).map((b) => b.level);
}

// ---------------------------------------------------------------- stage 2
/**
 * Verification questions for up to `perLevel` «знаю» words per tested level.
 *   → [{ id, en, level, options: [ru × 4], answer: index }]
 * Words without distractors cannot be checked and are left out.
 */
export function buildVerification(state, data, { rng = Math.random, perLevel = state?.opts?.verifyPerLevel ?? DEFAULTS.verifyPerLevel } = {}) {
  const byId = new Map((data?.items ?? []).map((it) => [it.id, it]));
  const out = [];
  for (const level of testedLevels(state)) {
    const yes = state.answers.filter((a) => a.kind === 'word' && a.level === level && a.yes);
    const candidates = yes.map((a) => byId.get(a.id)).filter((it) => it && Array.isArray(it.distractors) && it.distractors.length);
    for (const it of sample(candidates, perLevel, rng)) {
      const right = firstMeaning(it.ru);
      const wrong = [];
      for (const d of it.distractors) {
        const m = firstMeaning(d);
        if (m && norm(m) !== norm(right) && !wrong.some((w) => norm(w) === norm(m))) wrong.push(m);
        if (wrong.length === 3) break;
      }
      if (!wrong.length) continue;
      const options = shuffle([right, ...wrong], rng);
      out.push({ id: it.id, en: it.en, level, options, answer: options.indexOf(right) });
    }
  }
  return out;
}

// ---------------------------------------------------------------- result
/**
 * Final result.
 *   scoreTest(state, checks, counts) where checks = [{ id, level, correct }]
 *   → { level, placed, vocab, vocabRounded, fa, pseudoShown, warn, levels: [...], knownIds: [...] }
 * `placed` is false when not even A1 reached the pass mark (the result is then A1).
 */
export function scoreTest(state, checks = [], counts = {}, opts = {}) {
  const o = { ...DEFAULTS, ...(state?.opts ?? {}), ...opts };
  const levels = opts.levels ?? LEVELS;
  const answers = state?.answers ?? [];
  const pseudo = answers.filter((a) => a.kind === 'pseudo');
  const fa = falseAlarmRate(answers);
  const rows = levels.map((level) => {
    const { n, yes } = hitRate(answers, level);
    const hit = n ? yes / n : 0;
    const raw = n ? correctedScore(hit, fa) : 0;
    const mine = checks.filter((c) => c.level === level);
    const correct = mine.filter((c) => c.correct).length;
    const accuracy = mine.length ? correct / mine.length : 1;
    return {
      level,
      n,
      yes,
      hit,
      raw,
      verified: mine.length,
      correct,
      accuracy,
      score: clamp01(raw * accuracy),
      skipped: n === 0,
    };
  });
  let level = null;
  rows.forEach((r, i) => {
    if (r.score >= o.pass && rows.slice(0, i).every((x) => x.score >= o.floor)) level = r.level;
  });
  const vocab = rows.reduce((sum, r) => sum + (Number(counts?.[r.level]) || 0) * r.score, 0);
  const knownIds = checks.filter((c) => c.correct && c.id).map((c) => ({ id: c.id, level: c.level }));
  return {
    level: level ?? levels[0],
    placed: Boolean(level),
    vocab: Math.round(vocab),
    vocabRounded: roundVocab(vocab),
    fa,
    pseudoShown: pseudo.length,
    warn: fa > o.warnFa,
    stoppedAfter: state?.stoppedAfter ?? null,
    levels: rows,
    knownIds,
  };
}

/** Verified-known words strictly below `level` (for «Отметить слова ниже уровня как знакомые»). */
export function knownBelow(result, level, levels = LEVELS) {
  const cut = levels.indexOf(level);
  return (result?.knownIds ?? []).filter((k) => levels.indexOf(k.level) >= 0 && levels.indexOf(k.level) < cut);
}

/** settings.placement value (ARCHITECTURE §3.2): { level, vocab, date, scores }. */
export function toSettingsPlacement(result, date) {
  const scores = {};
  for (const r of result.levels) scores[r.level] = Math.round(r.score * 100) / 100;
  return { level: result.level, vocab: result.vocabRounded, date, scores };
}
