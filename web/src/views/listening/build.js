// Builds one listening run from the setup choices: picks the words, drops the ones that cannot be
// voiced or have no sentence, and prepares a distractor pool so the player does not wait for it.
import { loadCollection, resolveItems, makeCollection, mergeCollections } from '../../study/adapters.js';
import { getAudio } from '../../lib/data.js';
import { dayKey } from '../../lib/date.js';
import {
  progressCandidates, collectionCandidates, shuffle, sentenceReady, clipFor, levelsOf, isSentenceKind,
} from './sources.js';

const MIN_POOL = 24;

/** Thrown when nothing suitable was found; `message` is ready to show. */
export class EmptyRunError extends Error {
  constructor(message) {
    super(message);
    this.name = 'EmptyRunError';
  }
}

const EMPTY = {
  today: 'Сегодня ты ещё не учил слов. Пройди занятие «Учить» или выбери другой источник.',
  fav: 'Избранного пока нет. Отметь слова звёздочкой на карточке слова, и они появятся здесь.',
  hard: 'Трудных слов пока нет. Отметь слово как трудное на его карточке или выбери другой источник.',
  level: 'В этом уровне не нашлось слов для занятия. Выбери другой уровень.',
  phrasal: 'Фразовые глаголы не загрузились. Проверь соединение и попробуй ещё раз.',
};

/**
 * config: { kind, source, level, count, clipsOnly }
 * deps (tests): { progress: Map, reviews: [], rng, now, loadCollection, resolveItems, getAudio }
 * Returns { items: StudyItem[], collection, total: candidates found, short: boolean }.
 */
export async function buildRun(config, deps = {}) {
  const {
    progress = new Map(), reviews = [], rng = Math.random, now = new Date(),
    load = loadCollection, resolve = resolveItems, audio = getAudio,
  } = deps;
  const { kind, source, level, count = 10, clipsOnly = false } = config;

  // 1. Candidates, most relevant first.
  let base = null;
  let candidates;
  if (source === 'level' || source === 'phrasal') {
    base = source === 'level' ? await load('words', { levels: [level] }) : await load('phrasal');
    candidates = collectionCandidates(base.items, { items: progress, rng, count });
  } else {
    const keys = progressCandidates(source, { items: progress, reviews, today: dayKey(now), now: now.getTime() });
    // Favourites and difficult words: a fresh mix each run; today's words: latest first, then mixed.
    const ordered = source === 'today' ? keys : shuffle(keys, rng);
    const limit = Math.max(count * (isSentenceKind(kind) || clipsOnly ? 6 : 2), 40);
    const resolved = ordered.length ? await resolve(ordered.slice(0, limit)) : new Map();
    candidates = ordered.map((k) => resolved.get(k)).filter(Boolean);
  }
  if (!candidates.length) throw new EmptyRunError(EMPTY[source] ?? EMPTY.level);

  // 2. Filters: a sentence for sentence kinds, a neural clip when the device cannot speak.
  let index = null;
  if (clipsOnly) {
    try { index = await audio(); } catch { index = null; }
  }
  const fit = candidates.filter((it) => sentenceReady(it, kind) && (!clipsOnly || clipFor(it, index)));
  if (!fit.length) {
    if (clipsOnly) throw new EmptyRunError('Среди этих слов нет озвученных нейроголосом. Выбери «Слова уровня» или «Фразовые глаголы», либо установи английский голос на устройстве.');
    throw new EmptyRunError('У этих слов нет подходящих примеров. Выбери «Выбрать слово» или «Диктант», либо другой источник.');
  }
  const picked = (source === 'today' ? shuffle(fit.slice(0, count), rng) : fit.slice(0, count))
    .map((it) => (clipsOnly && !it.audio ? { ...it, audio: clipFor(it, index) } : it));

  // 3. Distractor pool: the source collection, or the levels / collections the words come from.
  const parts = [makeCollection(picked)];
  if (base) parts.push(base);
  if ((base?.items.length ?? 0) < MIN_POOL) {
    const jobs = [];
    const levels = levelsOf(picked);
    if (levels.length) jobs.push(load('words', { levels }));
    for (const c of new Set(picked.map((it) => it.collection))) {
      if (c !== 'words' && c !== base?.id) jobs.push(load(c));
    }
    const loaded = await Promise.allSettled(jobs);
    for (const r of loaded) if (r.status === 'fulfilled' && r.value) parts.push(r.value);
  }
  return { items: picked, collection: mergeCollections(...parts), total: fit.length, short: picked.length < count };
}
