// Text of a PDF without a library: objects (also in object streams), FlateDecode, ToUnicode maps, text operators.
// Scans have no text and encrypted files are refused; the caller says so to the reader.
import { unzlibSync, inflateSync } from 'fflate';

const latin = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return s; };
const MAX = 48 * 1024 * 1024;

function inflate(bytes) {
  try { return unzlibSync(bytes); } catch { try { return inflateSync(bytes.subarray(2)); } catch { return null; } }
}
function predict(data, columns) {
  const out = new Uint8Array(Math.floor(data.length / (columns + 1)) * columns);
  for (let r = 0, o = 0; (r + 1) * (columns + 1) <= data.length; r += 1) {
    const at = r * (columns + 1), kind = data[at];
    for (let c = 0; c < columns; c += 1, o += 1) out[o] = data[at + 1 + c] + (kind === 2 && r ? out[o - columns] : kind === 1 && c ? out[o - 1] : 0);
  }
  return out;
}

/** Map number → { dict, stream() } of all objects of the file. */
function readObjects(bytes) {
  const raw = latin(bytes), objects = new Map();
  let used = 0;
  for (const m of raw.matchAll(/(?:^|[\r\n\s])(\d+) \d+ obj\b/g)) {
    const from = m.index + m[0].length, end = raw.indexOf('endobj', from), at = raw.indexOf('stream', from);
    const has = at > 0 && (end < 0 || at < end) && /<<[\s\S]*>>\s*$/.test(raw.slice(from, at));
    const dict = raw.slice(from, has ? at : end < 0 ? from + 4000 : end);
    const stream = !has ? null : () => {
      let s = at + 6;
      if (raw[s] === '\r') s += 1;
      if (raw[s] === '\n') s += 1;
      const len = Number(/\/Length (\d+)(?! \d+ R)/.exec(dict)?.[1]);
      const stop = len && raw.slice(s + len, s + len + 20).includes('endstream') ? s + len : raw.indexOf('endstream', s);
      let data = bytes.subarray(s, stop);
      if (/\/FlateDecode/.test(dict)) { data = inflate(data); if (!data) return null; } else if (/\/Filter/.test(dict)) return null;
      used += data.length;
      if (used > MAX * 4) throw Error('Слишком большой документ.');
      const columns = Number(/\/Columns (\d+)/.exec(dict)?.[1]);
      return /\/Predictor 1[0-5]/.test(dict) && columns ? predict(data, columns) : data;
    };
    objects.set(Number(m[1]), { dict, stream });
  }
  for (const o of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm/.test(o.dict) || !o.stream) continue;
    const data = o.stream();
    if (!data) continue;
    const text = latin(data), n = Number(/\/N (\d+)/.exec(o.dict)?.[1]), first = Number(/\/First (\d+)/.exec(o.dict)?.[1]);
    const head = text.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i += 1) if (!objects.has(head[i * 2])) objects.set(head[i * 2], { dict: text.slice(first + head[i * 2 + 1], i + 1 < n ? first + head[i * 2 + 3] : undefined), stream: null });
  }
  return { objects, raw };
}

const utf16 = (hex) => { let s = ''; for (let i = 0; i + 3 < hex.length; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16)); return s; };
/** ToUnicode: { size: bytes in a code, map: code → text }. */
export function readCMap(text) {
  const map = new Map();
  let size = 1;
  for (const [, body] of text.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) size = Math.max(size, ((/<([0-9a-f]+)>/i.exec(body)?.[1].length) ?? 2) / 2);
  for (const [, body] of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, a, b] of body.matchAll(/<([0-9a-f]+)>\s*<([0-9a-f\s]+)>/gi)) map.set(parseInt(a, 16), utf16(b.replace(/\s/g, '')));
  for (const [, body] of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, a, b, one, many] of body.matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(?:<([0-9a-f\s]+)>|\[([^\]]*)\])/gi)) {
      const from = parseInt(a, 16), to = Math.min(parseInt(b, 16), from + 65535);
      if (many) [...many.matchAll(/<([0-9a-f]+)>/gi)].forEach(([, h], i) => map.set(from + i, utf16(h)));
      else { const s = utf16(one.replace(/\s/g, '')); for (let c = from; c <= to; c += 1) map.set(c, s.slice(0, -1) + String.fromCharCode(s.charCodeAt(s.length - 1) + c - from)); }
    }
  }
  return { size, map };
}

const WIN = { 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—' };
const ESC = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
const literal = (s) => s.replace(/\\(?:([0-7]{1,3})|\r?\n|([\s\S]))/g, (_, oct, c) => (oct ? String.fromCharCode(parseInt(oct, 8) & 255) : c ? ESC[c] ?? c : ''));
function decode(codes, font) {
  if (!font) return [...codes].map((c) => WIN[c.charCodeAt(0)] ?? c).join('');
  let s = '';
  for (let i = 0; i < codes.length; i += font.size) { let c = 0; for (let k = 0; k < font.size; k += 1) c = c * 256 + (codes.charCodeAt(i + k) || 0); s += font.map.get(c) ?? (font.size === 1 ? WIN[c] ?? String.fromCharCode(c) : ''); }
  return s;
}

/** Lines of one page: a new line when the pen goes down, a blank one when the gap is large. */
export function pageLines(content, fonts) {
  const token = /\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)|<[0-9a-fA-F\s]*>|\[|\]|\/[^\s/<>[\]()]+|[-+]?\d*\.?\d+|[A-Za-z'"*]+/g;
  let stack = [], font = null, y = 0, lead = 0, size = 12, scale = 1, line = '', last = null, list = false, group = '';
  const lines = [];
  const move = () => {
    if (last != null && Math.abs(y - last) > size * scale * 0.4) { lines.push(line); if (Math.abs(y - last) > size * scale * 1.9) lines.push(''); line = ''; }
    else if (line && !/\s$/.test(line)) line += ' ';
    last = y;
  };
  const read = (t) => decode(t[0] === '(' ? literal(t.slice(1, -1)) : (t.replace(/[<>\s]/g, '').match(/.{2}/g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16))).join(''), font);
  let moved = true;
  const show = (s) => { if (!s) return; if (moved) { move(); moved = false; } line += s; };
  for (const [t] of content.matchAll(token)) {
    if (t === '[') { list = true; group = ''; continue; }
    if (t === ']') { list = false; continue; }
    if (t[0] === '(' || t[0] === '<') { if (list) group += read(t); else stack.push(t); continue; }
    if (/^[-+.\d]/.test(t)) { if (list) { if (Number(t) < -180 && !/\s$/.test(group)) group += ' '; } else stack.push(Number(t)); continue; }
    if (t[0] === '/') { stack.push(t); continue; }
    const n = stack;
    stack = [];
    if (t === 'BT') { y = 0; moved = true; } else if (t === 'Tf') { font = fonts.get(String(n.at(-2)).slice(1)) ?? null; size = Math.abs(n.at(-1)) || size; }
    else if (t === 'Td' || t === 'TD') { y += (n[1] ?? 0) * scale; if (t === 'TD') lead = -(n[1] ?? 0); moved = true; }
    else if (t === 'Tm') { scale = Math.abs(n[3]) || 1; y = n[5] ?? 0; moved = true; } else if (t === 'TL') lead = n[0] ?? 0;
    else if (t === 'T*') { y -= (lead || size) * scale; moved = true; } else if (t === 'TJ') { show(group); group = ''; } else if (t === 'Tj') show(n.length ? read(String(n.at(-1))) : '');
    else if (t === "'" || t === '"') { y -= (lead || size) * scale; moved = true; show(n.length ? read(String(n.at(-1))) : ''); }
  }
  lines.push(line);
  return lines.map((l) => l.replace(/\s+/g, ' ').trim());
}

/** Lines of all pages into paragraphs: hyphens at the ends joined, page numbers dropped. */
export function joinLines(pages) {
  const out = [];
  let p = '';
  const push = () => { if (p) out.push(p); p = ''; };
  for (const lines of pages) {
    const long = Math.max(0, ...lines.map((l) => l.length));
    for (const [i, l] of lines.entries()) {
      if (!l) { if (/[.!?”"’:]$/.test(p)) push(); continue; }
      if (/^\d{1,4}$/.test(l) && (i < 3 || i > lines.length - 4)) continue;
      p = /[a-z]-$/.test(p) && /^[a-z]/.test(l) ? p.slice(0, -1) + l : p ? `${p} ${l}` : l;
      if (l.length < long * 0.7 && /[.!?”"’:]$/.test(l)) push();
    }
  }
  push();
  return out.join('\n');
}

const refs = (s) => [...s.matchAll(/(\d+) \d+ R/g)].map((m) => Number(m[1]));
export function pdfText(bytes) {
  if (latin(bytes.subarray(0, 1024)).indexOf('%PDF') < 0) throw Error('Это не PDF.');
  const { objects, raw } = readObjects(bytes);
  if (/\/Encrypt\s+\d+ \d+ R/.test(raw) || [...objects.values()].some((o) => /\/Type\s*\/XRef/.test(o.dict) && /\/Encrypt/.test(o.dict))) throw Error('PDF защищён паролем или запретом копирования.');
  const cache = new Map();
  const fontOf = (id) => {
    if (!cache.has(id)) { const to = /\/ToUnicode (\d+)/.exec(objects.get(id)?.dict ?? ''); const data = to && objects.get(Number(to[1]))?.stream?.(); cache.set(id, data ? readCMap(latin(data)) : null); }
    return cache.get(id);
  };
  const order = [], seen = new Set();
  const walk = (id, res) => {
    const o = objects.get(id);
    if (!o || seen.has(id)) return;
    seen.add(id);
    const own = /\/Resources/.test(o.dict) ? o.dict : res;
    if (/\/Type\s*\/Pages\b/.test(o.dict)) for (const k of refs(/\/Kids\s*\[([^\]]*)\]/.exec(o.dict)?.[1] ?? '')) walk(k, own);
    else order.push([o, own]);
  };
  for (const [id, o] of objects) if (/\/Type\s*\/Pages\b/.test(o.dict) && !/\/Parent/.test(o.dict)) walk(id, '');
  if (!order.length) for (const o of objects.values()) if (/\/Type\s*\/Page\b/.test(o.dict)) order.push([o, o.dict]);
  const pages = order.map(([o, resources]) => {
    const ref = /\/Resources (\d+) \d+ R/.exec(resources), res = ref ? objects.get(Number(ref[1]))?.dict ?? '' : resources;
    const direct = /\/Font\s*<<([\s\S]*?)>>/.exec(res)?.[1], far = /\/Font (\d+) \d+ R/.exec(res);
    const fonts = new Map([...(direct ?? (far ? objects.get(Number(far[1]))?.dict : '') ?? '').matchAll(/\/([^\s/<>[\]()]+)\s+(\d+) \d+ R/g)].map(([, name, id]) => [name, fontOf(Number(id))]));
    const c = /\/Contents\s*(\[[^\]]*\]|\d+ \d+ R)/.exec(o.dict)?.[1] ?? '';
    let parts = refs(c);
    if (parts.length === 1 && objects.get(parts[0]) && !objects.get(parts[0]).stream) parts = refs(objects.get(parts[0]).dict);
    return pageLines(parts.map((id) => { const d = objects.get(id)?.stream?.(); return d ? latin(d) : ''; }).join('\n'), fonts);
  });
  const text = joinLines(pages), letters = (text.match(/[A-Za-zА-Яа-яÄÖÜäöüß ]/g) ?? []).length;
  if (text.length < 40) throw Error('В этом PDF нет текста: похоже, это скан.');
  if (letters / text.length < 0.7) throw Error('Текст этого PDF закодирован необычно. Попробуй EPUB или TXT.');
  const title = /\/Title\s*\(((?:\\.|[^\\)])*)\)/.exec(raw)?.[1];
  return { text, title: title && !/^\xfe\xff/.test(title) ? literal(title).trim() : '' };
}
