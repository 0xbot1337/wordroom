// Fine levels (spec/v3-plan.md §1.1): difficulty d (0…12, one decimal), fine level (A1, A1+ … C2+) and the
// learning group (A1…C2) from several votes. See pipeline/README.md «Fine levels» for the formula.
import { LEVELS } from './util.js';

export const FINE_LEVELS = ['A1', 'A1+', 'A2', 'A2+', 'B1', 'B1+', 'B2', 'B2+', 'C1', 'C1+', 'C2', 'C2+'];
// list votes sit just below the middle of their group: a word between two lists lands on the «+» of the lower one
export const VOTE_POS = 0.9;
// vote weights (Wordroom 1 is teacher-made; LLM level estimates only for words no list knows)
export const WEIGHTS = { wordroom: 2, cefrj: 1.5, oxford: 1.5, octanove: 1, llm: 0.7 };
// how far the frequency score pulls a listed word away from its list position (0 = lists only, 1 = frequency only)
export const FREQ_PULL = 0.5;

const round1 = (x) => Math.round(x * 10) / 10;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const fineOf = (d) => FINE_LEVELS[clamp(Math.floor(d), 0, 11)];
export const groupOf = (d) => LEVELS[clamp(Math.floor(d / 2), 0, 5)];
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

// Frequency score on the wordfreq zipf scale: wordfreq lemma zipf blended with the Tatoeba lemma zipf (everyday,
// conversational sentences: fridge, homework, bus stop score higher there) and the NGSL rank.
export function freqScore(F) {
  let s = F.z || 0, w = 1;
  if (F.zt > 0) { s = s * 0.55 + F.zt * 0.45; }
  else if (F.z > 0) s -= 0.15; // never met in 2 M Tatoeba sentences: slightly harder than its web frequency says
  if (F.ngslRank) {
    // NGSL/SFI rank → zipf-like value (rank 100 ≈ 6.0, 1 000 ≈ 4.9, 3 000 ≈ 4.2, 10 000 ≈ 3.4, 30 000 ≈ 2.6)
    const zr = 7.3 - 1.1 * Math.log10(F.ngslRank) - (F.ngslRank > 3000 ? 0.15 * Math.log10(F.ngslRank / 3000) : 0);
    s = (s * w + zr * 0.25) / (w + 0.25);
  }
  return s;
}

// Monotone piecewise-linear map from frequency score to d, anchored at the median score of the words that the
// lists put in each group (→ 2g + VOTE_POS); neighbouring anchors are kept at least MIN_GAP apart (the B2 and C1
// lists have almost the same median frequency, which would make the map a cliff); extrapolated with the outer slopes.
export const MIN_GAP = 0.2;
export function frequencyMap(anchors) {
  const pts = anchors.filter((a) => a.s != null).map((a) => ({ s: a.s, d: 2 * a.g + VOTE_POS })).sort((a, b) => b.s - a.s);
  for (let i = 1; i < pts.length; i++) if (pts[i].s > pts[i - 1].s - MIN_GAP) pts[i].s = pts[i - 1].s - MIN_GAP;
  return (s) => {
    if (!pts.length) return 6;
    if (pts.length === 1) return clamp(pts[0].d + (pts[0].s - s) * 2, 0, 12);
    let i = 0;
    while (i < pts.length - 2 && s < pts[i + 1].s) i++;
    const a = pts[i], b = pts[i + 1];
    return clamp(a.d + ((a.s - s) * (b.d - a.d)) / (a.s - b.s), 0, 12);
  };
}

// entries: [{F: {legacy, cefrj, octanove, oxford, llm, z, zt, ngslRank, ngslCore, minD}, ...}]
// Sets e.d, e.fine, e.level and e.lsrc ('wordroom' | 'cefrj' | 'octanove' | 'freq').
export function assignLevels(entries, { log = () => {} } = {}) {
  const LV = (l) => LEVELS.indexOf(l);
  const votesOf = (F) => {
    const v = [];
    if (F.legacy) v.push([LV(F.legacy), WEIGHTS.wordroom, 'wordroom']);
    if (F.cefrj) v.push([LV(F.cefrj), WEIGHTS.cefrj, 'cefrj']);
    if (F.oxford) v.push([LV(F.oxford), WEIGHTS.oxford, 'oxford']);
    if (F.octanove) v.push([LV(F.octanove), WEIGHTS.octanove, 'octanove']);
    return v;
  };
  // anchors: median frequency score of the words whose lists agree on one group
  const byG = LEVELS.map(() => []);
  for (const e of entries) {
    const v = votesOf(e.F);
    if (!v.length || v.some((x) => x[0] !== v[0][0])) continue;
    e.F.s = freqScore(e.F);
    if (e.F.s > 0) byG[v[0][0]].push(e.F.s);
  }
  const anchors = byG.map((a, g) => ({ g, s: median(a), n: a.length }));
  log(`  fine levels: frequency anchors ${anchors.map((a) => `${LEVELS[a.g]} ${a.s?.toFixed(2)} (${a.n})`).join(', ')}`);
  const fmap = frequencyMap(anchors);
  for (const e of entries) {
    const F = e.F;
    const s = F.s ?? freqScore(F);
    const f = s > 0 ? fmap(s) : 11.5;
    const v = votesOf(F);
    let d;
    if (!v.length) {
      d = f;
      if (F.llm) d = (f * 1 + (2 * LV(F.llm) + VOTE_POS) * WEIGHTS.llm) / (1 + WEIGHTS.llm);
      if (F.ngslCore) d = Math.min(d, 7.9); // NGSL core vocabulary is at most B2
      if (F.minD != null) d = Math.max(d, F.minD);
    } else {
      const W = v.reduce((a, x) => a + x[1], 0);
      const Lm = v.reduce((a, x) => a + x[1] * (2 * x[0] + VOTE_POS), 0) / W;
      const gmin = Math.min(...v.map((x) => x[0])), gmax = Math.max(...v.map((x) => x[0]));
      d = Lm + FREQ_PULL * (f - Lm);
      // lists that agree keep the word in their group (frequency only decides «+» inside it); lists that
      // disagree let the word sit between their groups
      d = clamp(d, 2 * gmin, 2 * gmax + 1.9);
    }
    if (F.legacy) { const g = LV(F.legacy); d = clamp(d, 2 * g, 2 * g + 1.9); }
    d = clamp(round1(d), 0, 12);
    e.d = d;
    e.fine = fineOf(d);
    e.level = F.legacy || groupOf(d);
    if (F.legacy) e.lsrc = 'wordroom';
    else if (F.cefrj) e.lsrc = 'cefrj';
    else if (F.octanove) e.lsrc = 'octanove';
    else e.lsrc = 'freq';
  }
  return { anchors };
}

// Level and fine level for an item made of words (collocations, phrasal verbs): the hardest component, raised a
// little when the combination itself is rare. ds: difficulties of the components; s: frequency score of the item.
export function comboD(ds, extra = 0) {
  const base = ds.length ? Math.max(...ds) : 6;
  return clamp(round1(base + extra), 0, 12);
}
