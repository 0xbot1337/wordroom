// What the panel «Задания экзамена» shows, without the interface: joins the published tasks with decisions, remarks and statistics.
import { decide, mergeEdit } from '../../lib/exam-edits.js';

export const STATUS = { 0: 'Не проверено', 1: 'Автоматически проверено', 2: 'Проверено языковой моделью', 3: 'Требует редакторской проверки', 4: 'Одобрено редактором', 5: 'Исключено из публикации' };
export const CATEGORY = { key: 'Неправильный ключ', several: 'Несколько правильных', unclear: 'Непонятное объяснение', grammar: 'Грамматика', translation: 'Перевод', typo: 'Опечатка', context: 'Не хватает контекста', technical: 'Техническая', other: 'Другое' };
const keyOf = (group, id) => `${group}|${id}`;
/** «test:test-3:A1» of the log of answers belongs to the variant test-3, not to the topic of the question. */
export const placeOf = (grp, item) => { const m = /^test:([^:]+):(.+)$/.exec(item); return m ? [m[1], m[2]] : [grp, item]; };

/** Share of right answers with its honest spread (Wilson, 95 %). */
export function share(right, n) {
  const z = 1.96, p = right / n, d = 1 + z * z / n, mid = (p + z * z / (2 * n)) / d, half = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return { p, lo: mid - half, hi: mid + half };
}
/** What looks suspicious in the answers of learners: { hard, easy, dead: [options nobody chose], rival: an option chosen more often than the key }. */
export function suspicion(item, s) {
  if (!s) return null;
  const r = share(s.right_n, s.n), out = {}, count = (i) => Number(s.chosen?.[i] ?? 0);
  if (r.hi < 0.4) out.hard = true;
  if (r.lo > 0.9) out.easy = true;
  if (item.type === 'choice') {
    const wrong = item.options.map((_, i) => i).filter((i) => i !== item.answer), top = Math.max(...wrong.map(count));
    if (s.n >= 30) { const dead = wrong.filter((i) => !count(i)); if (dead.length) out.dead = dead; }
    if (top > count(item.answer) && top >= 5) out.rival = wrong.find((i) => count(i) === top);
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The decision in force in the form of the public list (published() in server/src/routes/exam-bank.js), or null. `history`:
 * the newest first. The last edit stays under a later approval or return.
 */
export function inForce(history) {
  const live = history.filter((e) => !e.undone_at), s = live.find((e) => e.action !== 'recheck'), d = live.find((e) => e.action === 'edit');
  const text = d && { p: d.patch, b: d.base, pv: d.version, id: String(d.id) };
  if (s?.action === 'restore') return d ? { a: 'edit', v: d.version, ...text } : null;
  return s ? { a: s.action, v: s.version, ...text } : null;
}

/** What the editor has seen of a task, for `expect` of the server: the last decision and how many are undone, as an undo adds no row. */
export function seenOf(history) {
  const undone = history.filter((e) => e.undone_at).length;
  return history.length ? `${history[0].id}${undone ? `:${undone}` : ''}` : null;
}

/** All tasks with everything known about them. `rows` comes from exam-dupes.js (rowsOf), `data` and `stats` from the server. */
export function joinBank(rows, data, stats = []) {
  const map = new Map(rows.map((r) => [keyOf(r.group, r.id), { ...r, published: r.item, st: r.item.st ?? 0, reports: [], history: [], stat: null }]));
  // Hidden at publication: they are not in the files at all, the editor still has to see them.
  for (const h of data.queue) { const g = h.group.replace(/^test:/, ''), k = keyOf(g, h.id); if (!map.has(k)) map.set(k, { group: g, test: h.group.startsWith('test:'), topic: h.topic ?? g, id: h.id, item: h.item, published: h.item, passage: h.passage?.text ?? null, st: h.st, hidden: true, note: h.note ?? '', reports: [], history: [], stat: null }); }
  for (const r of data.reports) map.get(keyOf(...placeOf(r.grp, r.item)))?.reports.push(r);
  for (const e of data.edits) map.get(keyOf(e.grp, e.item))?.history.push(e); // the newest first
  for (const x of map.values()) {
    x.key = keyOf(x.group, x.id);
    const now = inForce(x.history), last = x.history.find((e) => !e.undone_at);
    if (now) {
      const r = decide(x.published, now);
      // An excluded task is shown as it would come back.
      x.item = r.item ?? mergeEdit(x.published, now).item; x.conflict = r.conflict; x.st = now.a === 'exclude' ? 5 : 4;
    }
    if (last?.action === 'recheck' || x.conflict?.length) x.st = 3;
    // «На повторную проверку» after «Исключить» changes the status, not the site: the task stays hidden until it is returned.
    x.off = now?.a === 'exclude';
  }
  // Only the answers to the text that is shown now; rows without a version are about the published one.
  for (const s of stats) { const [g, i] = placeOf(s.grp, s.item), x = map.get(keyOf(g, i)); if (x && (s.version || x.published.v) === x.item.v && !(x.stat?.n >= s.n)) x.stat = s; }
  for (const x of map.values()) x.odd = suspicion(x.item, x.stat);
  return [...map.values()];
}

export const FILTERS = {
  todo: ['Ждут решения', (x) => x.reports.length > 0 || x.st === 3],
  reports: ['С жалобами', (x) => x.reports.length > 0],
  odd: ['Подозрительные ответы', (x) => Boolean(x.odd)],
  edited: ['Мои решения', (x) => x.history.length > 0],
  out: ['Исключённые', (x) => x.off || x.st === 5],
  auto: ['Только автоматическая проверка', (x) => x.st <= 1],
  all: ['Все', () => true],
};
export const textFor = (x) => [x.group, x.id, x.item.q, ...(x.item.options ?? []), ...(x.item.answers ?? []), ...(x.item.parts ?? [])].join(' ').toLowerCase();

/** Fields of the form -> the patch: only what really changed. */
export function patchOf(item, form) {
  const lines = (s) => s.split('\n').map((t) => t.trim()).filter(Boolean), patch = {}, put = (k, v) => { if (JSON.stringify(v) !== JSON.stringify(item[k] ?? (Array.isArray(v) ? [] : ''))) patch[k] = v; };
  if (item.q != null) put('q', form.q.trim());
  if (item.type === 'choice') { put('options', lines(form.options)); put('answer', Number(form.answer) - 1); const w = form.whyNot.split('\n').map((t) => t.trim() || null); if (w.some(Boolean)) put('whyNot', Array.from({ length: lines(form.options).length }, (_, i) => w[i] ?? null)); }
  if (item.type === 'write') put('answers', lines(form.answers));
  if (item.type === 'error') { put('parts', lines(form.parts)); put('answer', Number(form.answer) - 1); put('fix', form.fix.trim()); }
  put('why', form.why.trim()); if (form.level !== (item.level ?? 'medium')) patch.level = form.level;
  return patch;
}
export const formOf = (item) => ({ q: item.q ?? '', options: (item.options ?? []).join('\n'), answers: (item.answers ?? []).join('\n'), parts: (item.parts ?? []).join('\n'), answer: String((item.answer ?? 0) + 1), fix: item.fix ?? '', why: item.why ?? '', whyNot: (item.whyNot ?? []).map((t) => t ?? '').join('\n'), level: item.level ?? 'medium' });
