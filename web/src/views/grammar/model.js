// Pure logic for «Грамматика» and «Разговор»: light markup, answer checking, level ranges,
// progress bookkeeping (kv `theory`), teaching order. No DOM, no signals: unit tested in grammar.test.js.

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

// ---------------------------------------------------------------- light markup
/**
 * Splits «**bold**, *italic*, `code`» into [{ k: 't'|'b'|'i'|'c', s }]. Never produces HTML:
 * the renderer maps kinds to elements, so data cannot inject markup.
 */
export function parseMarkup(text) {
  const src = String(text ?? '');
  const out = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\*([^*\s](?:[^*]*[^*\s])?)\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push({ k: 't', s: src.slice(last, m.index) });
    if (m[1] != null) out.push({ k: 'b', s: m[1] });
    else if (m[2] != null) out.push({ k: 'c', s: m[2] });
    else out.push({ k: 'i', s: m[3] });
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ k: 't', s: src.slice(last) });
  return out;
}

/** Text without markup characters (for titles, aria-labels, speech). */
export const stripMarkup = (text) => parseMarkup(text).map((p) => p.s).join('');

// ---------------------------------------------------------------- levels
const lvlIx = (l) => LEVELS.indexOf(l);

/** «A2–C1» → [1, 4]; «B1» → [2, 2]; unknown → null. */
export function levelSpan(str) {
  const found = String(str ?? '').match(/[ABC][12]/gi);
  if (!found) return null;
  const ix = found.map((l) => lvlIx(l.toUpperCase())).filter((i) => i >= 0);
  if (!ix.length) return null;
  return [Math.min(...ix), Math.max(...ix)];
}

/** Does a «A2–C1» label include level `level` (A1…C2)? An empty level matches everything. */
export function levelMatches(str, level) {
  if (!level) return true;
  const span = levelSpan(str);
  const i = lvlIx(level);
  if (!span || i < 0) return false;
  return i >= span[0] && i <= span[1];
}

/** Levels (A1…C2) present in a list of labels, in CEFR order. */
export function presentLevels(labels) {
  const set = new Set();
  for (const l of labels) {
    const s = levelSpan(l);
    if (s) for (let i = s[0]; i <= s[1]; i++) set.add(LEVELS[i]);
  }
  return LEVELS.filter((l) => set.has(l));
}

// ---------------------------------------------------------------- answers
/**
 * Normal form for comparing typed answers: lower case, straight apostrophes and quotes, one kind of
 * dash and ellipsis, single spaces, no final punctuation. Contractions are NOT expanded:
 * «won't» equals «will not» only when both are listed in the key.
 */
export function normalizeAnswer(s) {
  let t = String(s ?? '')
    .toLowerCase()
    .replace(/[‘’‛ʼ`´]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s*(?:\.{3}|…)\s*/g, ' … ')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/\s*[.!?;,]+$/, '').trim();
  return t;
}

/** Splits a multi-gap key «Did … see» into its parts. */
export const splitKey = (answer) => String(answer ?? '').split(/\s*…\s*|\s*\.{3}\s*/);

/**
 * Checks values typed into the gaps of one item against every acceptable key.
 * `values` is an array with one string per gap. Returns true when the whole item is right.
 */
export function checkGaps(values, answers) {
  const vals = (values ?? []).map((v) => String(v ?? ''));
  if (!vals.length || vals.every((v) => !v.trim())) return false;
  const keys = (answers ?? []).filter((a) => String(a ?? '').trim());
  for (const key of keys) {
    const parts = splitKey(key);
    if (parts.length === vals.length) {
      if (parts.every((p, i) => normalizeAnswer(p) === normalizeAnswer(vals[i]))) return true;
    }
    // One input for a multi-part key, or a different split: compare as whole strings.
    if (normalizeAnswer(vals.join(' … ')) === normalizeAnswer(key)) return true;
    if (vals.length === 1 && normalizeAnswer(vals[0]) === normalizeAnswer(key)) return true;
  }
  return false;
}

/** Choice: letter prefix of an option «b) would be» / «B — …» (falls back to a, b, c by position). */
export function optionLetter(option, index) {
  const m = String(option ?? '').match(/^\s*([A-Za-z])\s*(?:[)\].:—–-])/);
  return (m ? m[1] : String.fromCharCode(97 + index)).toLowerCase();
}

/** Option text without its letter prefix. */
export function optionText(option) {
  return String(option ?? '').replace(/^\s*[A-Za-z]\s*(?:[)\].:—–-])\s*/, '');
}

/** Is option `index` one of the right answers (key lists letters, or the option text)? */
export function isCorrectOption(item, index) {
  const opt = item.options?.[index];
  const letter = optionLetter(opt, index);
  const text = normalizeAnswer(optionText(opt));
  return (item.answers ?? []).some((a) => {
    const n = normalizeAnswer(a);
    return n === letter || n === text || n === normalizeAnswer(opt);
  });
}

// ---------------------------------------------------------------- exercise structure
/** Does the item carry a key? */
export const hasKey = (item) => Array.isArray(item?.answers) && item.answers.some((a) => String(a ?? '').trim());

/**
 * How an `items` exercise item is shown: { parts: string[] (text between gaps), gaps } for inline gaps,
 * or { parts: [q], gaps: 0 } when the answer is typed below the question. Inline gaps only when the
 * number of «___» matches the number of key parts.
 */
export function itemLayout(item) {
  const q = String(item?.q ?? '');
  const parts = q.split(/_{2,}/);
  const gaps = parts.length - 1;
  if (gaps >= 1) {
    const keyParts = hasKey(item) ? Math.max(...item.answers.map((a) => splitKey(a).length)) : gaps;
    if (keyParts === gaps || !hasKey(item)) return { parts, gaps, inline: true };
  }
  return { parts: [q], gaps: 0, inline: false };
}

/** Number of input fields an item needs. */
export const inputCount = (item) => {
  const l = itemLayout(item);
  return l.inline ? l.gaps : 1;
};

/**
 * Text exercise: tokens [{ text } | { gap: n }] with numbered gaps «(1) ___» (or running numbers).
 * Returns null when the number of gaps does not match the items: the caller then shows the text
 * and a list of inputs.
 */
export function parseTextGaps(text, items) {
  const src = String(text ?? '');
  const re = /(?:\((\d+)\)\s*)?_{2,}/g;
  const tokens = [];
  let last = 0;
  let count = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) tokens.push({ text: src.slice(last, m.index) });
    count++;
    tokens.push({ gap: m[1] ? Number(m[1]) : count });
    last = m.index + m[0].length;
  }
  if (last < src.length) tokens.push({ text: src.slice(last) });
  if (!count || count !== (items ?? []).length) return null;
  const ns = new Set((items ?? []).map((i) => i.n));
  if (!tokens.filter((t) => t.gap != null).every((t) => ns.has(t.gap))) {
    // numbers do not match item numbers: fall back to the order of appearance
    let i = 0;
    return tokens.map((t) => (t.gap != null ? { gap: items[i++].n } : t));
  }
  return tokens;
}

/** Exercise needs a self-check (no usable key). */
export const isSelfCheck = (ex) => Boolean(ex?.selfCheck) || !(ex?.items ?? []).some(hasKey);

/** No model answers at all (speaking prompts, free writing): the learner just marks it done. */
export const isFreeform = (ex) => !(ex?.items ?? []).some(hasKey);

/** Items of an exercise that can be scored (the ones with a key). */
export const scorableItems = (ex) => (ex?.items ?? []).filter(hasKey);

// ---------------------------------------------------------------- progress (kv `theory`)
export const EMPTY_GRAMMAR = { read: null, practice: {} };

/** Progress of one lesson with defaults filled in. */
export function lessonProgress(theory, id) {
  const g = theory?.grammar?.[id];
  return { read: g?.read ?? null, practice: g?.practice ?? {} };
}

/** Returns a patch for updateTheory(): `fn` edits a copy of one lesson's progress. */
export function patchGrammar(theory, id, fn) {
  const cur = lessonProgress(theory, id);
  const next = fn({ ...cur, practice: { ...cur.practice } });
  return { grammar: { ...(theory?.grammar ?? {}), [id]: next } };
}

/** Patch that stores the score of one exercise. */
export function setScore(theory, lessonId, exerciseId, ok, total, at = Date.now()) {
  return patchGrammar(theory, lessonId, (g) => {
    g.practice[exerciseId] = { ok, total, at };
    return g;
  });
}

/** Patch toggling «прочитано». */
export function setRead(theory, id, read, at = Date.now()) {
  return patchGrammar(theory, id, (g) => ({ ...g, read: read ? at : null }));
}

/** Patch toggling «тема пройдена» for a speaking topic. */
export function setSpeakingDone(theory, id, done, at = Date.now()) {
  return { speaking: { ...(theory?.speaking ?? {}), [id]: { ...(theory?.speaking?.[id] ?? {}), done: done ? at : null } } };
}

/**
 * Summary of a lesson's practice: { done: exercises tried, total: exercises, ok, items, ratio }.
 * `exerciseIds` is the list of ids in the workbook (or only a count when ids are unknown).
 */
export function practiceSummary(lessonProg, exerciseIds = null, totalCount = null) {
  const scores = lessonProg?.practice ?? {};
  const ids = exerciseIds ?? Object.keys(scores);
  const total = totalCount ?? ids.length;
  let done = 0; let ok = 0; let items = 0;
  for (const id of ids) {
    const s = scores[id];
    if (!s) continue;
    done++;
    ok += s.ok;
    items += s.total;
  }
  return { done, total, ok, items, ratio: items ? ok / items : 0 };
}

/** Overall progress over the whole index: { read, lessons, exercisesDone, exercises }. */
export function overallProgress(theory, lessons) {
  let read = 0; let exercisesDone = 0; let exercises = 0;
  for (const l of lessons) {
    const p = lessonProgress(theory, l.id);
    if (p.read) read++;
    exercises += l.exercises ?? 0;
    exercisesDone += Math.min(Object.keys(p.practice).length, l.exercises ?? Infinity);
  }
  return { read, lessons: lessons.length, exercisesDone, exercises };
}

// ---------------------------------------------------------------- lists
/** Lessons sorted by number. */
export const byNumber = (list) => [...(list ?? [])].sort((a, b) => (a.n ?? 0) - (b.n ?? 0));

/** Groups lessons by `group` keeping the order of first appearance (numbered lessons). */
export function groupLessons(list) {
  const groups = new Map();
  for (const l of byNumber(list)) {
    const g = l.group || 'Другое';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(l);
  }
  return [...groups].map(([title, items]) => ({ title, items }));
}

const plain = (s) => stripMarkup(s ?? '').trim();

/**
 * Teaching order from the order document (index.order, blocks of content/practice/40-teaching-order.json):
 * stage notes «Этап 1. … (A1–A2)» followed by a table with the lesson number in the first column.
 * Returns [{ title, goal, items: [{ lesson, count, comment }] }]; lessons missing from the index are skipped.
 * Without the document: one stage with all lessons by number.
 */
export function teachingOrder(orderDoc, lessons) {
  const byN = new Map((lessons ?? []).map((l) => [Number(l.n), l]));
  const stages = [];
  for (const sec of orderDoc?.sections ?? []) {
    let stage = null;
    for (const b of sec.blocks ?? []) {
      if (b.t === 'note' && /^этап/i.test(b.title ?? '')) {
        stage = { title: plain(b.title), goal: plain(b.text), items: [] };
        stages.push(stage);
      } else if (b.t === 'table' && stage && /^№|номер/i.test(String(b.head?.[0] ?? ''))) {
        for (const row of b.rows ?? []) {
          const lesson = byN.get(parseInt(row[0], 10));
          if (!lesson) continue;
          stage.items.push({ lesson, count: plain(row[2]), comment: plain(row[3]) });
        }
      }
    }
  }
  const filled = stages.filter((s) => s.items.length);
  if (filled.length) return filled;
  const all = byNumber(lessons);
  return all.length ? [{ title: 'Все темы по порядку', goal: '', items: all.map((lesson) => ({ lesson, count: '', comment: '' })) }] : [];
}

/** The lesson to start with: first not yet read in the teaching order, or null. */
export function nextToRead(stages, theory) {
  for (const s of stages) {
    for (const it of s.items) if (!lessonProgress(theory, it.lesson.id).read) return it.lesson;
  }
  return null;
}

/** Previous / next lesson by number. */
export function neighbours(list, id) {
  const all = byNumber(list);
  const i = all.findIndex((l) => l.id === id);
  if (i < 0) return { prev: null, next: null };
  return { prev: all[i - 1] ?? null, next: all[i + 1] ?? null };
}

// ---------------------------------------------------------------- speaking
/** mm:ss */
export function formatClock(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Dialogue / vocabulary helpers. */
export const isMultiWord = (en) => /\s/.test(String(en ?? '').trim());

/** Id of the first section whose title matches nothing special: stable DOM ids for the contents list. */
export const sectionDomId = (i) => `sec-${i + 1}`;
