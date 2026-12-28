// Learner data backup (JSON, every synced store key) and word-list export (CSV).
// Import merges with last-writer-wins on updatedAt: a value from the file replaces the one on
// the device only when it is newer. Device-local keys (auth token, sync cursor, offline levels)
// are never exported.
import * as store from '../../lib/store.js';
import { dayKey } from '../../lib/date.js';
import { upgradeSettings } from '../../lib/limits.js';
import { STATUS, posLabel, COLLECTIONS, levelText } from '../../lib/labels.js';

export const BACKUP_APP = 'wordroom';
export const BACKUP_FORMAT = 3;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Pure: backup object from store values. */
export function buildBackup({ progress, settings, daily, focus, reviews, german = new Map(), theory = store.defaultTheory() }, now = new Date()) {
  const items = {};
  for (const item of progress.values()) items[store.itemKey(item.c, item.id)] = item;
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: new Date(now).toISOString(),
    items,
    german: Object.fromEntries(german),
    theory,
    settings,
    daily,
    focus,
    reviews,
  };
}

/** Current store → backup object. */
export function currentBackup(now = new Date()) {
  return buildBackup({
    progress: store.progress.value, german: store.german.value, theory: store.theory.value,
    settings: store.settings.value,
    daily: store.daily.value,
    focus: store.focus.value,
    reviews: store.reviews.value,
  }, now);
}

export class BackupError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BackupError';
  }
}

export const BACKUP_MESSAGES = {
  json: 'Файл не читается как JSON. Выбери файл резервной копии Wordroom с расширением .json.',
  shape: 'Это не резервная копия Wordroom. Выбери файл, который ты скачал кнопкой «Скачать резервную копию».',
  newer: 'Эта копия сделана более новой версией Wordroom. Обнови страницу и попробуй ещё раз.',
};

/**
 * Pure: parses and validates backup text. Returns a cleaned backup:
 * { exportedAt, items: [[key, value]], settings?, daily?, focus?, reviews: [] }.
 * Throws BackupError with a Russian message.
 */
export function parseBackup(text) {
  let raw;
  try {
    raw = JSON.parse(String(text ?? '').replace(/^﻿/, ''));
  } catch {
    throw new BackupError(BACKUP_MESSAGES.json);
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP || !isObj(raw.items)) throw new BackupError(BACKUP_MESSAGES.shape);
  if (Number(raw.format) > BACKUP_FORMAT) throw new BackupError(BACKUP_MESSAGES.newer);
  if (Number(raw.format) === 3 && (!isObj(raw.german) || !isObj(raw.theory) ||
      !isObj(raw.theory.grammar) || !isObj(raw.theory.speaking))) throw new BackupError(BACKUP_MESSAGES.shape);
  const german = Object.entries(isObj(raw.german) ? raw.german : {});
  if (german.some(([id,v])=>!id || id.length>240 || !isObj(v) || !Number.isSafeInteger(v.updatedAt))) throw new BackupError(BACKUP_MESSAGES.shape);
  const items = [];
  for (const [key, value] of Object.entries(raw.items)) {
    if (!key.startsWith('p:') || !isObj(value)) continue;
    const parsed = store.parseItemKey(key);
    if (!parsed || !store.COLLECTION_IDS.includes(parsed.c) || !parsed.id) continue;
    if (parsed.c === 'custom' && (typeof value.en !== 'string' || !value.en.trim())) continue;
    items.push([key, { ...value, c: parsed.c, id: parsed.id, updatedAt: Number(value.updatedAt) || 0 }]);
  }
  const reviews = Array.isArray(raw.reviews)
    ? raw.reviews.filter((r) => isObj(r) && typeof r.k === 'string' && Number.isFinite(Number(r.t)) && Number(r.r) >= 1 && Number(r.r) <= 4)
      .map((r) => ({ k: r.k, r: Number(r.r), t: Number(r.t), mode: typeof r.mode === 'string' ? r.mode : 'card', ms: Math.max(0, Number(r.ms) || 0) }))
    : [];
  return {
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    items, german, theory: isObj(raw.theory) ? raw.theory : null,
    settings: isObj(raw.settings) ? raw.settings : null,
    daily: isObj(raw.daily) ? raw.daily : null,
    focus: isObj(raw.focus) ? raw.focus : null,
    reviews,
  };
}

/** Pure: what an import would change, for the confirmation step. */
export function previewImport(backup, { progress, settings, daily, focus, reviews, german=store.german.peek(), theory=store.theory.peek() }) {
  let newer = 0;
  let added = 0;
  let older = 0;
  let custom = 0;
  for (const [key, value] of backup.items) {
    const local = progress.get(key.slice(2));
    if (value.c === 'custom') custom += 1;
    if (!local) added += 1;
    else if (value.updatedAt > (local.updatedAt || 0)) newer += 1;
    else older += 1;
  }
  const seen = new Set(reviews.map((r) => `${r.k}|${r.t}`));
  const newReviews = backup.reviews.filter((r) => !seen.has(`${r.k}|${r.t}`)).length;
  const objNewer = (v, local) => Boolean(v && (Number(v.updatedAt) || 0) > (local?.updatedAt || 0));
  return {
    de: backup.german.length,
    deChanged: backup.german.filter(([id,v])=>!german.has(id)||v.updatedAt>german.get(id).updatedAt).length,
    theory: objNewer(backup.theory,theory),
    total: backup.items.length,
    added,
    newer,
    older,
    custom,
    reviews: newReviews,
    settings: objNewer(backup.settings, settings),
    daily: objNewer(backup.daily, daily),
    focus: objNewer(backup.focus, focus),
  };
}

const strip = ({ updatedAt, ...rest }) => rest; // eslint-disable-line no-unused-vars

/**
 * Applies a parsed backup to the store (LWW). Applied values are written as local changes, so
 * they are saved to IndexedDB and pushed to the server on the next sync.
 * Returns counts { items, settings, daily, focus, reviews }.
 */
export function applyBackup(backup) {
  const updates = [];
  for (const [key, value] of backup.items) {
    const local = store.progress.value.get(key.slice(2));
    if (local && value.updatedAt <= (local.updatedAt || 0)) continue;
    const { c, id } = value;
    updates.push([c, id, () => ({ ...store.defaultItem(c, id), ...strip(value), c, id })]);
  }
  if (updates.length) store.updateItems(updates);
  const res = { items: updates.length, settings: false, daily: false, focus: false, reviews: 0 };
  const newer = (v, local) => v && (Number(v.updatedAt) || 0) > (local?.updatedAt || 0);
  const restored = backup.german.filter(([id,v])=>!store.german.peek().has(id)||v.updatedAt>store.german.peek().get(id).updatedAt);
  res.de = restored.length;
  store.restoreGerman(restored);
  if(newer(backup.theory,store.theory.peek())){
    store.updateTheory(strip(backup.theory));
    res.theory=true;
  }
  if (newer(backup.settings, store.settings.value)) {
    store.updateSettings(() => ({ ...store.DEFAULT_SETTINGS, ...strip(upgradeSettings(backup.settings)) }));
    res.settings = true;
  }
  if (newer(backup.focus, store.focus.value)) {
    store.updateFocus(() => ({ ...store.defaultFocus(), ...strip(backup.focus) }));
    res.focus = true;
  }
  if (newer(backup.daily, store.daily.value)) {
    const rolled = store.rollDaily({ ...store.defaultDaily(), ...backup.daily }, dayKey());
    store.updateDaily(() => strip(rolled));
    res.daily = true;
  }
  if (backup.reviews.length) res.reviews = store.mergeReviews(backup.reviews);
  return res;
}

/** File name «wordroom-backup-2026-12-08.json». */
export const backupFileName = (now = new Date()) => `wordroom-backup-${dayKey(now)}.json`;
export const csvFileName = (now = new Date()) => `wordroom-words-${dayKey(now)}.csv`;

// ---------------------------------------------------------------- CSV
export const CSV_HEADER = ['Слово', 'Перевод', 'Часть речи', 'Уровень', 'Раздел', 'Статус', 'Избранное', 'Трудное', 'Следующее повторение', 'Пример', 'Заметка', 'id'];

/** One CSV cell: quoted when it contains the separator, quotes or line breaks; formula-safe. */
export function csvCell(value, sep = ';') {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  if (s.includes(sep) || /["\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Pure: the learner's word list (every item with progress, a mark or a custom word) as CSV.
 * `lookup(key)` → { en, ru, pos, level, lsrc } from the dictionary (null when unknown).
 * Separator «;» and a BOM, so Excel with Russian settings opens it in columns.
 */
export function buildCsv(progressItems, lookup = () => null, { sep = ';' } = {}) {
  const lines = [CSV_HEADER.map((h) => csvCell(h, sep)).join(sep)];
  const list = [...progressItems]
    .filter((p) => p.c === 'custom' || (p.status && p.status !== 'new') || p.fav || p.hard || p.card)
    .map((p) => ({ p, d: p.c === 'custom' ? p : lookup(`${p.c}:${p.id}`) ?? {} }))
    .sort((a, b) => String(a.d.en ?? a.p.id).localeCompare(String(b.d.en ?? b.p.id), 'en', { sensitivity: 'base' }));
  for (const { p, d } of list) {
    const pos = p.c === 'custom' && p.kind === 'phrasal' ? 'phrasal' : d.pos;
    const note = [p.notes?.association, p.notes?.memory].filter(Boolean).join(' / ');
    lines.push([
      d.en ?? p.id,
      d.ru ?? '',
      pos ? posLabel(pos) : '',
      d.level ? levelText(d.level, d.lsrc) : '',
      COLLECTIONS[p.c] ?? p.c,
      STATUS[p.status] ?? STATUS.new,
      p.fav ? 'да' : '',
      p.hard ? 'да' : '',
      p.card?.due && (p.status === 'learning' || p.status === 'review') ? dayKey(new Date(p.card.due)) : '',
      p.c === 'custom' ? p.example ?? '' : p.notes?.personalExample ?? '',
      note,
      `${p.c}:${p.id}`,
    ].map((v) => csvCell(v, sep)).join(sep));
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** Saves text as a file download (browser only). */
export function downloadText(text, fileName, type = 'application/json') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
