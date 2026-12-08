// Listening mode: pure helpers (no DOM, no store) — what to practise, where the words come from,
// which of them can be voiced on this device. Unit-tested in listening.test.js.
import { audioKey } from '../../lib/normalize.js';
import { buildCloze } from '../../study/cloze.js';

/** What to practise. `exercise` is the SessionPlayer practice kind, `task` the ListenExercise sentence task. */
export const KINDS = [
  { value: 'choose', label: 'Выбрать слово', hint: 'Слышишь слово и выбираешь его из четырёх вариантов.', exercise: 'listening', listen: 'choose' },
  { value: 'dictation', label: 'Диктант', hint: 'Слышишь слово и пишешь его по-английски.', exercise: 'dictation', listen: 'dictation' },
  { value: 'sentence', label: 'Перевести предложение', hint: 'Слышишь пример и выбираешь его перевод.', exercise: 'listen-sentence', listen: 'sentence', task: 'translate' },
  { value: 'gap', label: 'Вписать пропущенное слово', hint: 'Слышишь пример целиком и вписываешь слово, которое скрыто в тексте.', exercise: 'listen-gap', listen: 'sentence', task: 'gap' },
];
export const kindOf = (value) => KINDS.find((k) => k.value === value) ?? KINDS[0];
/** Sentence kinds are always voiced by the device: there are no sentence clips. */
export const isSentenceKind = (value) => value === 'sentence' || value === 'gap';

export const SOURCES = [
  { value: 'today', label: 'Слова сегодняшнего дня', hint: 'Что ты учил и повторял сегодня.' },
  { value: 'level', label: 'Слова уровня', hint: 'Сначала те, что ты уже учишь, потом новые по порядку.' },
  { value: 'fav', label: 'Избранное', hint: 'Слова, отмеченные звёздочкой.' },
  { value: 'hard', label: 'Трудные', hint: 'Отмеченные как трудные и те, в которых ты часто ошибаешься.' },
  { value: 'phrasal', label: 'Фразовые глаголы', hint: 'Сначала те, что ты уже учишь.' },
];

export const COUNTS = [10, 20, 30];
export const SPEEDS = [0.75, 1, 1.25];
export const LEECH_LAPSES = 6;

const DAY = 86_400_000;
const isActive = (it) => it?.status === 'learning' || it?.status === 'review';
const keyOfItem = (it) => `${it.c}:${it.id}`;

/** Fisher–Yates on a copy. */
export function shuffle(list, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Progress-based candidates (keys 'collection:id'), most relevant first:
 *   today — introduced today (firstSeen) or reviewed today (review log), latest first;
 *   fav — favourites; hard — marked difficult or a leech (lapses ≥ 6).
 * Paused items and custom words without text are left out.
 */
export function progressCandidates(source, { items, reviews = [], today, now = Date.now() } = {}) {
  const list = items instanceof Map ? [...items.values()] : Array.from(items || []);
  const usable = (it) => it && it.status !== 'paused' && (it.c !== 'custom' || it.en);
  if (source === 'fav') return list.filter((it) => usable(it) && it.fav).map(keyOfItem);
  if (source === 'hard') {
    return list
      .filter((it) => usable(it) && (it.hard || (it.card?.lapses ?? 0) >= LEECH_LAPSES))
      .map(keyOfItem);
  }
  if (source === 'today') {
    const since = startOf(today, now);
    const byKey = new Map(list.map((it) => [keyOfItem(it), it]));
    const seen = new Set();
    const out = [];
    for (let i = reviews.length - 1; i >= 0; i--) {
      const r = reviews[i];
      if (!r || r.t < since) continue;
      if (seen.has(r.k)) continue;
      const it = byKey.get(r.k);
      if (it && !usable(it)) continue;
      seen.add(r.k);
      out.push(r.k);
    }
    for (const it of list) {
      if (it.firstSeen !== today || !usable(it)) continue;
      const k = keyOfItem(it);
      if (!seen.has(k)) { seen.add(k); out.push(k); }
    }
    return out;
  }
  return [];
}

function startOf(today, now) {
  if (typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)) {
    const [y, m, d] = today.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  return now - DAY;
}

/** Counts for the progress-based sources (shown on the setup screen). */
export function sourceCounts(opts) {
  return {
    today: progressCandidates('today', opts).length,
    fav: progressCandidates('fav', opts).length,
    hard: progressCandidates('hard', opts).length,
  };
}

/**
 * Collection-based candidates (level words, phrasal entries): items the learner is learning or
 * reviewing first (shuffled), then the rest in collection order (listed and frequent first),
 * known and paused items last / left out. Returns StudyItems.
 */
export function collectionCandidates(collectionItems, { items, rng = Math.random, count = 10 } = {}) {
  const get = (key) => (items instanceof Map ? items.get(key) : null);
  const active = [];
  const fresh = [];
  const known = [];
  for (const it of collectionItems || []) {
    const p = get(it.key);
    if (p?.status === 'paused') continue;
    if (isActive(p)) active.push(it);
    else if (p?.status === 'known') known.push(it);
    else fresh.push(it);
  }
  // A small window of the next new words keeps the run at the learner's frontier but varied.
  const window = shuffle(fresh.slice(0, Math.max(count * 3, 30)), rng);
  return [...shuffle(active, rng), ...window, ...shuffle(known, rng).slice(0, count)];
}

/** Neural clip hash for an item, or null (level rows carry `audio`; legacy ids are in audio.json). */
export function clipFor(item, audioIndex) {
  if (!item) return null;
  if (item.audio) return item.audio;
  if (!audioIndex) return null;
  if (item.collection !== 'custom' && audioIndex.byId?.[item.id]) return audioIndex.byId[item.id];
  return audioIndex.byText?.[audioKey(item.en || '')] ?? null;
}

/** Can a sentence card be built for the item (without waiting for details)? */
export function sentenceReady(item, kind) {
  if (!item) return false;
  if (kind === 'sentence') {
    if (item.ex && item.exRu) return true;
    return Boolean((item.examples || []).some((e) => e?.en && e?.ru));
  }
  if (kind === 'gap') return Boolean(buildCloze(item));
  return true;
}

/**
 * State of the device voice:
 *   'ok' — an English voice exists · 'loading' — voices not reported yet (wait a moment)
 *   'none' — speech works but there is no English voice · 'unsupported' — no speechSynthesis at all
 */
export function deviceVoiceState({ synth, voices = [], settled = true }) {
  if (!synth) return 'unsupported';
  if (voices.length) return 'ok';
  return settled ? 'none' : 'loading';
}

/** Is the selected voice a neural one (clips) or the device voice? */
export const isNeuralVoice = (voice) => voice === 'heart' || voice === 'bella' || !voice;

/**
 * What the run can voice, given the device state and the chosen voice:
 *   { canRun, clipsOnly, message: null | { tone: 'warn' | 'bad', title, text } }
 * clipsOnly — word kinds keep only items with a neural clip.
 */
export function voicePlan({ kind, voice, state }) {
  const deviceOk = state === 'ok' || state === 'loading';
  if (deviceOk) return { canRun: true, clipsOnly: false, message: null };
  const sentence = isSentenceKind(kind);
  const what = state === 'unsupported' ? 'Этот браузер не умеет озвучивать текст' : 'На устройстве нет английского голоса';
  if (sentence) {
    return {
      canRun: false,
      clipsOnly: false,
      message: {
        tone: 'bad',
        title: `${what}, поэтому предложения не прозвучат.`,
        text: 'Нейроголос записан только для отдельных слов. Выбери «Выбрать слово» или «Диктант» либо установи английский голос (как — ниже).',
      },
    };
  }
  if (!isNeuralVoice(voice)) {
    return {
      canRun: false,
      clipsOnly: false,
      message: {
        tone: 'bad',
        title: `${what}, а выбран голос устройства.`,
        text: 'Выбери нейроголос Heart или Bella: им озвучены слова основного списка, фразовые глаголы и «Образы».',
      },
    };
  }
  return {
    canRun: true,
    clipsOnly: true,
    message: {
      tone: 'warn',
      title: `${what}.`,
      text: 'В занятие попадут только слова с нейроголосом: основной список, фразовые глаголы и «Образы». Чтобы слушать любые слова и предложения, установи английский голос.',
    },
  };
}

/** How to install an English voice on this platform (one short instruction). */
export function voiceHelp(ua = '') {
  const s = String(ua);
  if (/Telegram/i.test(s)) return 'В Telegram голос устройства часто недоступен. Открой Wordroom в браузере: Chrome, Edge или Safari.';
  if (/Android/i.test(s)) return 'Android: Настройки → Специальные возможности → Синтез речи. Выбери «Синтезатор речи Google» и скачай английский голос, затем перезапусти браузер.';
  if (/iPhone|iPad|iPod/i.test(s)) return 'iPhone и iPad: Настройки → Универсальный доступ → Устная речь → Голоса → English. Скачай голос и перезагрузи страницу.';
  if (/Macintosh|Mac OS X/i.test(s)) return 'Mac: Системные настройки → Универсальный доступ → Устная речь → Системный голос → Управление голосами → English. Затем перезагрузи страницу.';
  if (/Windows/i.test(s)) return 'Windows: Параметры → Время и язык → Речь → Добавить голоса → English (United States). После установки перезапусти браузер.';
  if (/Linux/i.test(s)) return 'Linux: установи speech-dispatcher и espeak-ng (или Chrome с голосами Google), затем перезапусти браузер.';
  return 'Установи английский голос в настройках речи системы и перезапусти браузер, или открой Wordroom в Chrome, Edge или Safari.';
}

/** Speed label: 0.75 → «0,75×». */
export const speedLabel = (r) => `${String(r).replace('.', ',')}×`;

/** Speed options: the three standard ones plus the current setting when it is another value. */
export function speedOptions(current) {
  const list = SPEEDS.slice();
  const c = Number(current);
  if (c && !list.includes(c)) list.push(c);
  return list.sort((a, b) => a - b).map((r) => ({ value: r, label: speedLabel(r) }));
}

/** Levels present among items (for loading a distractor pool). */
export function levelsOf(items) {
  return [...new Set(items.filter((it) => it.collection === 'words' && it.level).map((it) => it.level))];
}
