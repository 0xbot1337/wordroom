// A small writer of SQLite files: ordinary tables and indexes, whole file at once, no overflow pages. Enough for an
// Anki deck; a row that does not fit into a quarter of a page is refused.
const PAGE = 32768;
const enc = new TextEncoder();

export function varint(value) {
  let n = BigInt(value);
  if (n < 0n) throw new RangeError('negative varint');
  const out = [Number(n & 0x7fn)];
  for (n >>= 7n; n > 0n; n >>= 7n) out.unshift(Number(n & 0x7fn) | 0x80);
  if (out.length > 8) throw new RangeError('varint too long');
  return out;
}

/** A record: header with the types, then the values. Numbers are integers, the rest is text or null. */
export function record(values) {
  const types = [], body = [];
  for (const v of values) {
    if (v == null) { types.push(0); continue; }
    if (typeof v === 'number') {
      if (!Number.isSafeInteger(v)) throw new TypeError('integers only');
      if (v === 0) { types.push(8); continue; }
      if (v === 1) { types.push(9); continue; }
      const [type, size] = v >= -128 && v < 128 ? [1, 1] : v >= -32768 && v < 32768 ? [2, 2] : v >= -(2 ** 31) && v < 2 ** 31 ? [4, 4] : [6, 8];
      types.push(type);
      const big = BigInt.asUintN(size * 8, BigInt(v));
      for (let i = size - 1; i >= 0; i--) body.push(Number((big >> BigInt(i * 8)) & 0xffn));
      continue;
    }
    const bytes = enc.encode(String(v));
    types.push(13 + bytes.length * 2);
    for (const b of bytes) body.push(b);
  }
  const head = types.flatMap((t) => varint(t));
  let size = head.length + 1;
  if (size > 127) size += 1;
  return Uint8Array.from([...varint(size), ...head, ...body]);
}

const compareText = (a, b) => { const x = enc.encode(a), y = enc.encode(b); for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; };
const compare = (a, b) => { for (let i = 0; i < a.length; i++) { const d = typeof a[i] === 'number' ? a[i] - b[i] : compareText(a[i], b[i]); if (d) return d; } return 0; };

/**
 * tables: [{ name, sql, rows: [[rowid, values]] ascending, indexes: [{ name, sql, columns: [index of the value | 'rowid'] }] }]
 * → Uint8Array of the database. An INTEGER PRIMARY KEY column is given as null in `values`.
 */
export function writeSqlite(tables, { userVersion = 0 } = {}) {
  const pages = [null]; // page 1 is written last

  function build(cells, bytesAt, { leaf, inner, children, offset = 0 }) {
    const buf = new Uint8Array(PAGE), view = new DataView(buf.buffer);
    let end = PAGE;
    const head = offset + (children ? 12 : 8);
    cells.forEach((c, i) => { end -= c.length; buf.set(c, end); view.setUint16(head + i * 2, end); });
    if (head + cells.length * 2 > end) throw new RangeError('page overflow');
    buf[offset] = children ? inner : leaf;
    view.setUint16(offset + 3, cells.length);
    view.setUint16(offset + 5, end);
    if (children) view.setUint32(offset + 8, children);
    return buf;
  }
  const add = (buf) => { pages.push(buf); return pages.length; };
  const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const room = PAGE - 12;
  const check = (c) => { if (c.length > PAGE / 4 - 40) throw new RangeError('row too long'); return c; };

  /** Rows of a table: leaves keep the rows, inner pages the largest rowid of each child. */
  function tableTree(rows) {
    let level = [], cells = [], size = 0, last = 0;
    const flush = () => { level.push([add(build(cells, 0, { leaf: 13, inner: 5 })), last]); cells = []; size = 0; };
    for (const [id, values] of rows) {
      const payload = values instanceof Uint8Array ? values : record(values);
      if (payload.length > PAGE - 60) throw new RangeError('row too long');
      const cell = Uint8Array.from([...varint(payload.length), ...varint(id), ...payload]);
      if (cells.length && size + cell.length + 2 > room) flush();
      cells.push(cell); size += cell.length + 2; last = id;
    }
    flush();
    while (level.length > 1) {
      const next = [];
      for (let i = 0; i < level.length; i += 1500) {
        const part = level.slice(i, i + 1500), right = part.at(-1);
        next.push([add(build(part.slice(0, -1).map(([page, id]) => Uint8Array.from([...u32(page), ...varint(id)])), 0, { leaf: 13, inner: 5, children: right[0] })), right[1]]);
      }
      level = next;
    }
    return level[0][0];
  }

  /** Keys of an index: every key once, the one between two pages stands in their parent. */
  function indexTree(keys) {
    const cellOf = (k) => { const p = check(record(k)); return Uint8Array.from([...varint(p.length), ...p]); };
    let level = [], seps = [], cells = [], size = 0;
    const sorted = [...keys].sort(compare).map(cellOf);
    sorted.forEach((cell, i) => {
      if (cells.length && size + cell.length + 2 > room && i < sorted.length - 1) {
        level.push(add(build(cells, 0, { leaf: 10, inner: 2 }))); seps.push(cell); cells = []; size = 0;
      } else if (size + cell.length + 2 > room) {
        // The last key would be alone behind a separator: give it one from this page.
        const sep = cells.pop();
        level.push(add(build(cells, 0, { leaf: 10, inner: 2 }))); seps.push(sep); cells = [cell]; size = cell.length + 2;
      } else { cells.push(cell); size += cell.length + 2; }
    });
    level.push(add(build(cells, 0, { leaf: 10, inner: 2 })));
    if (level.length === 1) return level[0];
    const inner = seps.map((s, i) => Uint8Array.from([...u32(level[i]), ...s]));
    if (inner.reduce((n, c) => n + c.length + 2, 0) > room) throw new RangeError('index too large');
    return add(build(inner, 0, { leaf: 10, inner: 2, children: level.at(-1) }));
  }

  const master = [];
  for (const t of tables) {
    master.push(['table', t.name, t.name, tableTree(t.rows), t.sql]);
    for (const ix of t.indexes ?? []) {
      master.push(['index', ix.name, t.name, indexTree(t.rows.map(([id, v]) => [...ix.columns.map((c) => (c === 'rowid' ? id : v[c])), id])), ix.sql]);
    }
  }
  const cells = master.map((values, i) => { const p = record(values); return Uint8Array.from([...varint(p.length), ...varint(i + 1), ...p]); });
  const one = build(cells, 0, { leaf: 13, inner: 5, offset: 100 });
  const view = new DataView(one.buffer);
  one.set(enc.encode('SQLite format 3\0'));
  view.setUint16(16, PAGE);
  one.set([1, 1, 0, 64, 32, 32], 18);
  view.setUint32(24, 1); view.setUint32(28, pages.length);
  view.setUint32(40, 1); view.setUint32(44, 4);
  view.setUint32(56, 1); view.setUint32(60, userVersion);
  view.setUint32(92, 1); view.setUint32(96, 3045000);
  pages[0] = one;
  const out = new Uint8Array(pages.length * PAGE);
  pages.forEach((p, i) => out.set(p, i * PAGE));
  return out;
}
