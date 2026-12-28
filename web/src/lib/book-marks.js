// Places, bookmarks and quotes of the learner's own books: theory.books = { [book id]: { t: title, n: pages, p: page,
// at: ms, marks: { [page]: ms }, notes: [{ id, p, q, n, at }], gone: { [mark or note]: ms } } }.
// The text of a book never leaves the device; the id is made of the text, so the same file on a phone opens at the same page.
const BOOKS = 30, NOTES = 80, MARKS = 60;
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, n) => String(v ?? '').slice(0, n);

export function bookId(source) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < source.length; i += 1) { const c = source.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return `b${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
function join(a, b) {
  const x = obj(a), y = obj(b), late = num(y.at) > num(x.at) ? y : x;
  const gone = {};
  for (const src of [x.gone, y.gone]) for (const [k, t] of Object.entries(obj(src))) gone[k] = Math.max(gone[k] ?? 0, num(t));
  const marks = {}, notes = new Map();
  for (const src of [x.marks, y.marks]) for (const [p, t] of Object.entries(obj(src))) if (!(gone[`m${p}`] >= num(t))) marks[p] = Math.max(marks[p] ?? 0, num(t));
  for (const n of [...(Array.isArray(x.notes) ? x.notes : []), ...(Array.isArray(y.notes) ? y.notes : [])]) if (n?.id && !gone[n.id] && !(notes.get(n.id)?.at > n.at)) notes.set(n.id, { id: String(n.id), p: num(n.p), q: text(n.q, 300), n: text(n.n, 300), at: num(n.at) });
  const newest = (e) => e.sort((p, q) => q[1] - p[1]);
  return {
    t: text(late.t, 120), n: num(late.n), p: num(late.p), at: num(late.at),
    marks: Object.fromEntries(newest(Object.entries(marks)).slice(0, MARKS)),
    notes: [...notes.values()].sort((p, q) => q.at - p.at).slice(0, NOTES), gone: Object.fromEntries(newest(Object.entries(gone)).slice(0, 100)),
  };
}
export function mergeBooks(a, b) {
  const out = {};
  for (const id of new Set([...Object.keys(obj(a)), ...Object.keys(obj(b))])) if (/^b[a-z0-9]{4,20}$/.test(id)) out[id] = join(a?.[id], b?.[id]);
  return Object.fromEntries(Object.entries(out).sort((p, q) => q[1].at - p[1].at).slice(0, BOOKS));
}
const change = (theory, id, patch) => ({ books: mergeBooks(theory?.books, { [id]: { ...theory?.books?.[id], ...patch } }) });
export const placeIn = (theory, id) => theory?.books?.[id] ?? null;
export const withPlace = (theory, book, page, at = Date.now()) => change(theory, book.bookId, { t: book.title, n: book.pages.length, p: page, at });
export function withMark(theory, id, page, at = Date.now()) {
  const on = theory?.books?.[id]?.marks?.[page];
  return change(theory, id, on ? { gone: { ...theory.books[id].gone, [`m${page}`]: at } } : { marks: { ...theory?.books?.[id]?.marks, [page]: at } });
}
export const withNote = (theory, id, { page, quote, note = '', key = null }, at = Date.now()) => change(theory, id, { notes: [{ id: key ?? `n${at.toString(36)}`, p: page, q: quote, n: note, at }, ...(theory?.books?.[id]?.notes ?? [])] });
export const withoutNote = (theory, id, key, at = Date.now()) => change(theory, id, { gone: { ...theory?.books?.[id]?.gone, [key]: at } });
