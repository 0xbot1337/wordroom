// Pure logic for the collection pages («Фразовые глаголы», «С картинок»): groups, progress
// numbers, status filters, study links and the separability («Грамматика») exercise.
// No DOM and no store access, so everything here is unit-tested directly.
import { isDue } from '../../lib/srs.js';
import { normalize } from '../../lib/normalize.js';

// ---------------------------------------------------------------- progress numbers

/** Status of an item in the learner's progress (default 'new'). */
export const statusOf = (p) => p?.status ?? 'new';

/** «Выучено»: the learner knows it, or it passed learning and is in the review cycle. */
export const isLearned = (p) => {
  const s = statusOf(p);
  return s === 'known' || (s === 'review' && Boolean(p?.card));
};

/** Due for review now (a scheduled card whose due date has come). */
export const isDueItem = (p, now = new Date()) => Boolean(p?.card) && statusOf(p) !== 'known' && statusOf(p) !== 'paused' && isDue(p, now);

/** Display status: learned / learning / new / paused (review without a card counts as learning). */
export function displayStatus(p) {
  const s = statusOf(p);
  if (s === 'paused') return 'paused';
  if (isLearned(p)) return s === 'known' ? 'known' : 'review';
  if (s === 'learning' || s === 'review') return 'learning';
  return 'new';
}

/**
 * Numbers for a set of StudyItems:
 *   { total, learned, learning, fresh, due, paused }
 * `getProgress(item)` returns the learner's progress item or null.
 */
export function progressStats(items, getProgress, now = new Date()) {
  const out = { total: 0, learned: 0, learning: 0, fresh: 0, due: 0, paused: 0 };
  for (const it of items) {
    const p = getProgress(it);
    out.total += 1;
    const d = displayStatus(p);
    if (d === 'known' || d === 'review') out.learned += 1;
    else if (d === 'learning') out.learning += 1;
    else if (d === 'paused') out.paused += 1;
    else out.fresh += 1;
    if (isDueItem(p, now)) out.due += 1;
  }
  return out;
}

/** Progress map lookup for a StudyItem (progress keys are `<collection>:<id>`, same as item.key). */
export const progressGetter = (map) => (it) => map?.get?.(it.key) ?? null;

// ---------------------------------------------------------------- filters

export const STATUS_FILTERS = [
  { value: 'all', label: 'Все' },
  { value: 'new', label: 'Новые' },
  { value: 'learning', label: 'Учу' },
  { value: 'learned', label: 'Выучено' },
];

/** Filters items by display status and a search string (en, ru, plus extra text from `textOf`). */
export function filterItems(items, getProgress, { status = 'all', q = '', textOf = null } = {}) {
  const needle = normalize(q);
  return items.filter((it) => {
    if (status !== 'all') {
      const d = displayStatus(getProgress(it));
      if (status === 'learned' && d !== 'known' && d !== 'review') return false;
      if (status === 'learning' && d !== 'learning') return false;
      if (status === 'new' && d !== 'new') return false;
    }
    if (!needle) return true;
    const hay = normalize([it.en, it.ru, textOf ? textOf(it) : ''].join(' '));
    return hay.includes(needle);
  });
}

// ---------------------------------------------------------------- study links

export const PRACTICE_N = 20;

/** `#/learn?…` / `#/review?…` / `#/practice/<mode>?…` hrefs for one collection scope. */
export function studyLinks(collection, scope) {
  const s = scope || 'all';
  const learnQs = new URLSearchParams({ collection, scope: s }).toString();
  const practice = (mode) => `#/practice/${mode}?${new URLSearchParams({ c: collection, scope: s, list: 'all', n: String(PRACTICE_N) }).toString()}`;
  return {
    learn: `#/learn?${learnQs}`,
    review: `#/review?${learnQs}`,
    cards: practice('cards'),
    quiz: practice('quiz'),
    spelling: practice('spelling'),
    sentences: practice('sentences'),
  };
}

// ---------------------------------------------------------------- phrasal groups

/** Group ids in the URL: '/phrasal/p:UP'. Also accepts 'up', 'p-up', 'give', 'v-give' (case-insensitive). */
export function resolveGroupId(raw, groups = {}) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (s === 'all') return 'all';
  const all = { ...(groups.particles || {}), ...(groups.verbs || {}) };
  if (all[s]) return s;
  const up = s.toUpperCase();
  const prefixed = up.replace(/^([PV])[-:]/, (_, k) => `${k.toLowerCase()}:`);
  if (all[prefixed]) return prefixed;
  if (all[`p:${up}`]) return `p:${up}`;
  if (all[`v:${up}`]) return `v:${up}`;
  return null;
}

/** Path of a phrasal group page. */
export const groupPath = (id) => `/phrasal/${encodeURIComponent(id)}`;

/**
 * Group list for the index: [{ id, kind: 'particle'|'verb', label, description, items }].
 * Order is the data order; empty groups are dropped.
 */
export function phrasalGroups(data, items) {
  const out = [];
  const add = (kind, map) => {
    for (const [id, [label, description = '']] of Object.entries(map || {})) {
      const members = items.filter((it) => (it.groups || []).includes(id));
      if (members.length) out.push({ id, kind, label, description, items: members });
    }
  };
  add('particle', data?.groups?.particles);
  add('verb', data?.groups?.verbs);
  return out;
}

/** One group (or 'all') → { id, kind, label, description, items } or null. */
export function phrasalGroup(data, items, id) {
  if (id === 'all') return { id: 'all', kind: 'all', label: 'Все фразовые глаголы', description: '', items };
  const p = data?.groups?.particles?.[id];
  const v = data?.groups?.verbs?.[id];
  const def = p ?? v;
  if (!def) return null;
  return { id, kind: p ? 'particle' : 'verb', label: def[0], description: def[1] ?? '', items: items.filter((it) => (it.groups || []).includes(id)) };
}

/** Bare-verb senses for a verb group (notes.senses['go'] for v:GO), or []. */
export function verbSenses(data, group) {
  if (!group || group.kind !== 'verb') return [];
  const verb = String(group.label).toLowerCase();
  const s = data?.notes?.senses?.[verb];
  return Array.isArray(s) ? s : [];
}

/** Notes of one phrasal entry: { structure, particle, usage, senses } (personal fields first). */
export function phrasalNotes(data, en, personal = null) {
  const grammar = data?.notes?.grammar?.[en] ?? [];
  const senses = data?.notes?.senses?.[en];
  return {
    structure: personal?.structure || grammar[0] || '',
    particle: personal?.particle || grammar[1] || '',
    usage: Array.isArray(data?.notes?.usage?.[en]) ? data.notes.usage[en] : [],
    senses: Array.isArray(senses) ? senses : [],
  };
}

// ---------------------------------------------------------------- separability («Грамматика»)

/** The four answers of the old «Разделяемость» select. */
export const GRAMMAR_CHOICES = [
  { value: 'separable', label: 'Разделяемый' },
  { value: 'inseparable', label: 'Неразделяемый' },
  { value: 'intransitive', label: 'Без прямого дополнения' },
  { value: 'depends', label: 'Зависит от значения' },
];

export const grammarLabel = (value) => GRAMMAR_CHOICES.find((c) => c.value === value)?.label ?? '';

/**
 * Classifies a structure note ("Разделяемый. Дополнение можно…", "Без прямого дополнения в этом
 * значении…", or the old select value) into one of GRAMMAR_CHOICES, or null when there is no note.
 * Notes that describe several meanings with different behaviour count as 'depends'.
 */
export function classifyStructure(text) {
  const s = String(text ?? '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!s) return null;
  if (s.startsWith('неразделяем')) return 'inseparable';
  if (s.startsWith('разделяем')) return 'separable';
  if (s.startsWith('без прямого дополнения') || s.startsWith('без дополнения')) return 'intransitive';
  if (s.startsWith('зависит')) return 'depends';
  // e.g. "Поиск разделяемый: look up the word… «Улучшаться» без прямого дополнения" — two meanings.
  return 'depends';
}

/**
 * Questions for the grammar run: one per item that has a structure note.
 * Returns [{ key, item, answer, structure, particle }] in shuffled order (rng for tests).
 */
export function grammarQuestions(items, notesOf, { rng = Math.random, limit = Infinity } = {}) {
  const out = [];
  for (const it of items) {
    const n = notesOf(it);
    const answer = classifyStructure(n?.structure);
    if (!answer) continue;
    out.push({ key: it.key, item: it, answer, structure: n.structure, particle: n.particle ?? '' });
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, limit);
}

// ---------------------------------------------------------------- text helpers

/** Splits a template phrase ("I prefer ... to ...") into text parts and gaps: [{ text } | { gap: true }]. */
export function templateParts(en) {
  const s = String(en ?? '');
  if (!/\.\.\.|…/.test(s)) return [{ text: s }];
  const out = [];
  s.split(/(\.\.\.|…)/).forEach((part) => {
    if (part === '...' || part === '…') out.push({ gap: true });
    else if (part) out.push({ text: part });
  });
  return out;
}

export const isTemplate = (en) => /\.\.\.|…/.test(String(en ?? ''));
