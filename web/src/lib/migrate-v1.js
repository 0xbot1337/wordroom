// One-time import of the old site's localStorage (ARCHITECTURE §3.3, spec/legacy-app.md §4,
// spec/legacy-shell.md §15). Old keys are only read, never written or deleted.
// Idempotent: settings.migratedFromV1 marks it done; items that already exist are not touched.
import { dayKey, isValidDayKey } from './date.js';
import { fitNotes } from '../views/focus/focus-logic.js';
import { cardFromLegacy, LEECH_LAPSES } from './srs.js';
import { posFromRu, POS } from './labels.js';
import * as store from './store.js';

export const V1_KEYS = {
  words: 'wordroom-progress-v1',
  phrasal: 'wordroom-phrasal-progress-v1',
  images: 'wordroom-image-progress-v1',
  plan: 'wordroom-classic-plan-v1',
  dashboard: 'wordroom-dashboard-v1',
  speech: 'wordroom-speech-v1',
  music: 'wordroom-focus-music-v1',
  theme: 'wordroom-theme',
};

const STATUSES = ['new', 'learning', 'review', 'known', 'paused'];
const REGISTERS = ['formal', 'informal', 'slang', 'BrE', 'AmE'];
const RATES = [0.75, 0.85, 1, 1.1, 1.25];
const TRACKS = ['quiet', 'steady', 'deep', 'evening'];
const PLAN_CHOICES = [5, 10, 20, 30, 40, 50, 100];
const NOTE_FIELDS = ['association', 'memory', 'personalExample', 'source'];
const LIST_FIELDS = ['collocations', 'synonyms', 'antonyms', 'family'];

/** Raw strings of every old key (null when absent). Reads only. */
export function readV1(ls = globalThis.localStorage) {
  const out = {};
  for (const [name, key] of Object.entries(V1_KEYS)) {
    try { out[name] = ls?.getItem(key) ?? null; } catch { out[name] = null; }
  }
  return out;
}

const parse = (raw) => {
  if (raw == null) return null;
  try { return JSON.parse(raw); } catch { return null; }
};
const str = (v, max = 1000) => (typeof v === 'string' ? v.slice(0, max) : '');
const strList = (v, max = 8, len = 120) =>
  Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, len)))].slice(0, max) : [];

/** Old derived status (legacy-app.md §4.2). */
export function legacyStatus(rec) {
  if (!rec || typeof rec !== 'object') return 'new';
  if (STATUSES.includes(rec.status)) return rec.status;
  if (rec.mastered) return 'known';
  return rec.stage < 0 ? 'learning' : 'review';
}

function convertRecord(rec, det, today) {
  const status = legacyStatus(rec);
  const memory = rec?.memory && rec.memory.version === 1 ? rec.memory : null;
  const mistakes = Number(rec?.mistakes) || 0;
  const attempts = Number(rec?.attempts) || 0;
  let card = null;
  const scheduled = status === 'learning' || status === 'review' || (status === 'paused' && (memory || rec?.due));
  if (rec && scheduled) {
    card = cardFromLegacy(
      {
        successes: memory?.successes ?? 0,
        interval: memory?.interval ?? 1,
        lapses: memory?.lapses ?? 0,
        lastReview: isValidDayKey(memory?.lastReview) ? memory.lastReview : isValidDayKey(rec.first) ? rec.first : null,
        due: isValidDayKey(rec.due) ? rec.due : today,
        mistakes,
      },
      today,
    );
  }
  const item = {
    status,
    card,
    fav: Boolean(det?.favorite),
    hard: mistakes > 0 || (card?.lapses ?? 0) >= LEECH_LAPSES,
    ...(mistakes > 0 || (card?.lapses ?? 0) >= LEECH_LAPSES ? { hardAuto: true } : {}), // the old site had no flag set by hand
    notes: Object.fromEntries(NOTE_FIELDS.map((f) => [f, str(det?.notes?.[f])])),
    lists: Object.fromEntries(LIST_FIELDS.map((f) => [f, strList(det?.lexical?.[f])])),
    registers: Array.isArray(det?.register) ? det.register.filter((r) => REGISTERS.includes(r)) : [],
    tags: strList(det?.tags, 12, 35),
    firstSeen: isValidDayKey(rec?.first) ? rec.first : null,
  };
  if (attempts || mistakes) item.legacy = { attempts, mistakes };
  // Lossless extras from the old "Дополнить словарные поля" form and "Запоминаем в связке".
  const lex = det?.lexical;
  if (lex && typeof lex === 'object') {
    const extra = {};
    for (const f of ['stress', 'forms', 'confusing', 'structure', 'particle']) if (str(lex[f], 400)) extra[f] = str(lex[f], 400);
    if (Array.isArray(lex.senses) && lex.senses.length) extra.senses = strList(lex.senses, 5, 300);
    if (Array.isArray(lex.examples) && lex.examples.length) {
      extra.examples = lex.examples.filter((e) => e && typeof e.en === 'string').slice(0, 5).map((e) => ({ en: str(e.en, 300), ru: str(e.ru, 300) }));
    }
    if (Object.keys(extra).length) item.lexical = extra;
  }
  if (str(det?.practicePhrase, 160)) item.practicePhrase = str(det.practicePhrase, 160);
  return item;
}

function customFields(cw, collection) {
  const pos = collection === 'phrasal' ? 'phrasal' : POS[cw?.pos] ? cw.pos : posFromRu(cw?.pos);
  const out = {
    en: str(cw?.en, 100),
    ru: str(cw?.ru, 240),
    pos,
    example: str(cw?.example, 300),
    kind: collection === 'phrasal' ? 'phrasal' : 'word',
    origin: collection,
  };
  if (typeof cw?.level === 'string' && /^[ABC][12]$/.test(cw.level)) out.level = cw.level;
  if (Array.isArray(cw?.groups) && cw.groups.length) out.groups = strList(cw.groups, 10, 40);
  return out;
}

const LEVEL_MAP = { 'A1-A2': 'A1', A1: 'A1', A2: 'A2', bridge: 'B1', B1: 'B1', B2: 'B2' };

/**
 * Pure conversion of raw old values → { items, settings, focus, found, counts }.
 * items: progress-item fields with c and id (no updatedAt). custom:<uuid> ids become
 * collection 'custom' with id <uuid>.
 */
export function convertV1(raw, { today = dayKey() } = {}) {
  const items = [];
  const counts = { words: 0, phrasal: 0, images: 0, custom: 0 };
  let found = false;
  let hasProgress = false;
  const settings = {};

  for (const collection of ['words', 'phrasal', 'images']) {
    const p = parse(raw[collection]);
    if (!p || typeof p !== 'object' || !p.cards || typeof p.cards !== 'object') continue;
    found = true;
    const cards = p.cards;
    const details = p.details && typeof p.details === 'object' ? p.details : {};
    const custom = Array.isArray(p.custom) ? p.custom.filter((cw) => cw && typeof cw.id === 'string') : [];
    const customById = new Map(custom.map((cw) => [cw.id, cw]));
    const ids = new Set([...Object.keys(cards), ...Object.keys(details), ...customById.keys()]);
    for (const oldId of ids) {
      const rec = cards[oldId];
      const det = details[oldId];
      if (rec) hasProgress = true;
      const isCustom = oldId.startsWith('custom:');
      const c = isCustom ? 'custom' : collection;
      const id = isCustom ? oldId.slice('custom:'.length) : oldId;
      const item = { c, id, ...convertRecord(rec, det, today) };
      if (isCustom) {
        const cw = customById.get(oldId);
        if (!cw) continue; // annotations of a custom word that no longer exists
        Object.assign(item, customFields(cw, collection));
      }
      items.push(item);
      counts[c]++;
    }
    if (collection === 'words' && LEVEL_MAP[p.level]) settings.level = LEVEL_MAP[p.level];
  }

  const speech = parse(raw.speech);
  if (speech && typeof speech === 'object') {
    found = true;
    if (typeof speech.voice === 'string' && (speech.voice === 'heart' || speech.voice === 'bella' || speech.voice.startsWith('device:'))) settings.voice = speech.voice;
    if (RATES.includes(Number(speech.rate))) settings.rate = Number(speech.rate);
  }

  const music = parse(raw.music);
  if (music && typeof music === 'object') {
    found = true;
    const volume = Number(music.volume);
    settings.music = {
      track: TRACKS.includes(music.track) ? music.track : 'quiet',
      volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.45,
    };
  }

  const plan = parse(raw.plan);
  if (plan?.settings && PLAN_CHOICES.includes(Number(plan.settings.new))) {
    found = true;
    settings.dailyNew = Number(plan.settings.new);
  }

  let focus = null;
  const dash = parse(raw.dashboard);
  if (dash && typeof dash === 'object') {
    found = true;
    if (str(dash.name, 30).trim()) settings.name = str(dash.name, 30).trim();
    focus = {
      goal: str(dash.goal, 160),
      duration: [15, 25, 45].includes(Number(dash.duration)) ? Number(dash.duration) : 25,
      quickNote: str(dash.quickNote, 2000),
      notes: Array.isArray(dash.notes)
        ? fitNotes(dash.notes.filter((n) => n && typeof n.text === 'string').slice(0, 500).map((n) => ({ text: str(n.text, 2000), created: typeof n.created === 'string' ? n.created : null })))
        : [],
      days: dash.days && typeof dash.days === 'object' ? dash.days : {},
      seenIntro: Boolean(dash.seenIntro),
    };
  }

  // The old site stored 'light' on every load, so only an explicit 'dark' is a real choice.
  const theme = dash?.theme ?? raw.theme;
  if (theme === 'dark') { settings.theme = 'dark'; found = true; }
  if (raw.theme != null) found = true;

  if (hasProgress || settings.name || focus?.notes?.length) settings.onboardingDone = true;

  return { items, settings, focus, found, counts };
}

/**
 * Runs the migration against the store (main.jsx, after store.load()).
 * Returns { status: 'done'|'skipped'|'nothing', migrated }.
 */
export async function runMigrationV1({ localStorage: ls = globalThis.localStorage, today = dayKey() } = {}) {
  if (store.settings.value.migratedFromV1) return { status: 'skipped', migrated: 0 };
  const raw = readV1(ls);
  if (!Object.values(raw).some((v) => v != null)) return { status: 'nothing', migrated: 0 };
  const out = convertV1(raw, { today });
  if (!out.found) return { status: 'nothing', migrated: 0 };
  const fresh = out.items.filter((it) => !store.getItem(it.c, it.id));
  if (fresh.length) store.updateItems(fresh.map((it) => [it.c, it.id, it]));
  if (out.focus && !store.focus.value.updatedAt) store.updateFocus(out.focus);
  // Settings already edited in the new app (or synced) win over the old ones.
  const untouched = !store.settings.value.updatedAt;
  store.updateSettings({ ...(untouched ? out.settings : {}), migratedFromV1: true });
  await store.flush();
  return { status: 'done', migrated: fresh.length, counts: out.counts };
}
