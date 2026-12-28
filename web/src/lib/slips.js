// Profile of language mistakes: theory.slips = { 'YYYY-MM-DD': { [kind]: times } } for sentences the learner wrote or
// built. Spelling and listening mistakes with words come from the review log, topics of lessons from theory.grammar.
import { addDays, dayKey, isValidDayKey } from './date.js';

export const KINDS = {
  article: { label: 'Артикли', to: '/weak?kind=article' },
  prep: { label: 'Предлоги', to: '/weak?kind=prep' },
  tense: { label: 'Времена', to: '/weak?kind=tense' },
  agreement: { label: 'Окончание -s и согласование', to: '/weak?kind=agreement' },
  order: { label: 'Порядок слов и вопросы', to: '/weak?kind=order' },
  modal: { label: 'Модальные глаголы', to: '/weak?kind=modal' },
  form: { label: 'Глагол с to и с -ing', to: '/weak?kind=form' },
  comparison: { label: 'Сравнения', to: '/weak?kind=comparison' },
  collocation: { label: 'Сочетания слов', to: '/weak?kind=collocation' },
  noun: { label: 'Исчисляемые и неисчисляемые', to: '/weak?kind=noun' },
  spelling: { label: 'Написание слов', to: '/practice/spelling?c=all&list=ready&n=20' },
  ear: { label: 'Слова на слух', to: '/listening' },
};
const KEEP = 120;
const num = (v) => (Number.isFinite(v) && v > 0 ? Math.min(999, Math.floor(v)) : 0);
const trim = (days) => Object.fromEntries(Object.entries(days ?? {}).filter(([d, v]) => isValidDayKey(d) && v && typeof v === 'object').sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, KEEP));

export function withSlips(slips, kinds, day = dayKey()) {
  const row = { ...slips?.[day] };
  for (const k of kinds) if (Object.hasOwn(KINDS, k)) row[k] = num(row[k]) + 1;
  return trim({ ...slips, [day]: row });
}
/** Two devices: the larger number of each cell. */
export function mergeSlips(a, b) {
  const out = {};
  for (const src of [a, b]) for (const [d, row] of Object.entries(src ?? {})) for (const [k, n] of Object.entries(row ?? {})) if (Object.hasOwn(KINDS, k)) (out[d] ??= {})[k] = Math.max(num(out[d]?.[k]), num(n));
  return trim(out);
}

/** Last 30 days against the 30 before: [{ kind, label, to, n, before, change }], the most frequent first. */
export function slipProfile(slips = {}, log = [], today = dayKey()) {
  const from = addDays(today, -29), prev = addDays(today, -59), rows = new Map();
  const add = (k, d, n) => {
    if (!Object.hasOwn(KINDS, k) || d < prev || d > today) return;
    const r = rows.get(k) ?? { kind: k, ...KINDS[k], n: 0, before: 0 };
    if (d >= from) r.n += n; else r.before += n;
    rows.set(k, r);
  };
  for (const [d, row] of Object.entries(slips ?? {})) for (const [k, n] of Object.entries(row ?? {})) add(k, d, num(n));
  for (const r of log) if (r?.r === 1 && (r.mode === 'type' || r.mode === 'listen')) add(r.mode === 'type' ? 'spelling' : 'ear', dayKey(new Date(r.t)), 1);
  return [...rows.values()].filter((r) => r.n || r.before).map((r) => ({ ...r, change: r.before ? r.n - r.before : null })).sort((a, b) => b.n - a.n || b.before - a.before);
}
