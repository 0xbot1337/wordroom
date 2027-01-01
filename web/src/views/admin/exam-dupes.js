// Repeated and too similar tasks of an exam. Pure: used by the panel and by `node pipeline/src/exam-dupes.js`.
// It only reports. What to do with a pair is decided by a person: nothing is deleted here.
const NAMES = /\b(?:Mr|Mrs|Ms|Dr)\.?\s+/g;
const FUNC = new Set(('a an the this that these those my your his her its our their i you he she it we they me him us them who whom whose which what when where why how ' +
  'am is are was were be been being do does did done have has had having will would shall should can could may might must ought need dare to not no nor never ' +
  'of in on at by for with about against between into through during before after above below from up down out off over under again further then once since until till ' +
  'and but or if because as while although though unless so than too very just there here all any both each few more most other some such only own same much many little ' +
  'already yet still ever always often usually now yesterday tomorrow today last next ago every while').split(' '));
const plain = (s) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/_{2,}/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const stem = (w) => w.replace(/'s?$/, '').replace(/(?:ies|ied)$/, 'y').replace(/(?:ing|ed|es|s|ly)$/, '');

/** The sentence of a task with the right answer in it. */
export function textOf(item) {
  if (item.type === 'error') return (item.parts ?? []).join(' ');
  const key = item.type === 'choice' ? item.options?.[item.answer] : item.answers?.[0];
  return String(item.q ?? '').includes('___') ? String(item.q).replace(/_{2,}/, ` ${key ?? ''} `) : String(item.q ?? '');
}
export const keyOf = (item) => plain(item.type === 'choice' ? item.options?.[item.answer] : item.type === 'error' ? item.fix : item.answers?.[0]);
/** «Ann has lived here for ten years» -> «N has * here for # *»: what is left when names and contents change. */
export const skeleton = (text) => String(text).replace(NAMES, '').replace(/([a-z,;] )([A-Z][a-z]+)/g, '$1NAME').replace(/_{2,}/g, ' ')
  .split(/[^A-Za-z0-9']+/).filter(Boolean).map((w) => (w === 'NAME' ? 'N' : /\d/.test(w) ? '#' : FUNC.has(w.toLowerCase()) ? w.toLowerCase() : '*')).join(' ');
const jaccard = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };

/**
 * rows: [{ group, test, id, item, passage }] (`test`: a full variant). Returns { exact, near, paraphrase, templates, passages, options, inTest, leak }:
 * pairs { a, b, score } or clusters { key, rows }. Ids of rows are their indexes.
 */
export function findDupes(rows, { near = 0.8, para = 0.75, template = 6 } = {}) {
  const info = rows.map((r) => {
    const text = plain(textOf(r.item)), words = new Set(text.split(' ').filter(Boolean));
    return { text, words, content: new Set([...words].filter((w) => !FUNC.has(w)).map(stem)), key: keyOf(r.item) };
  });
  const out = { exact: [], near: [], paraphrase: [], templates: [], passages: [], options: [], inTest: [], stems: [], traps: [], leak: [] };
  // Questions to a text («Пропуск (2)…») say nothing without it: their texts are compared instead.
  const alone = rows.map((r, i) => r.passage == null && info[i].words.size >= 3);
  const by = (fn) => { const m = new Map(); rows.forEach((r, i) => { const k = fn(r, i); if (k == null) return; if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };

  for (const [key, list] of by((r, i) => (alone[i] ? info[i].text : null))) if (list.length > 1) out.exact.push({ key, rows: list });
  // Candidates share a rare word: comparing everything with everything would take minutes.
  const index = new Map();
  info.forEach((x, i) => { if (alone[i]) for (const w of x.content) { if (!index.has(w)) index.set(w, []); index.get(w).push(i); } });
  info.forEach((x, i) => {
    if (!alone[i]) return;
    const rare = [...x.content].sort((a, b) => index.get(a).length - index.get(b).length).slice(0, 4), seen = new Set();
    for (const w of rare) for (const j of index.get(w).slice(0, 400)) if (j > i) seen.add(j);
    for (const j of seen) {
      if (info[j].text === x.text) continue;
      const score = jaccard(x.words, info[j].words), sense = jaccard(x.content, info[j].content);
      const pair = score >= near ? 'near' : sense >= para && x.content.size >= 3 && x.key === info[j].key ? 'paraphrase' : null;
      if (pair) out[pair].push({ a: i, b: j, score: Math.round(Math.max(score, sense) * 100) / 100 });
    }
  });
  for (const [key, list] of by((r, i) => (alone[i] && info[i].words.size >= 5 ? `${r.group.replace(/^test-.*/, 'test')}|${skeleton(textOf(r.item))}|${info[i].key}` : null))) if (list.length >= template) out.templates.push({ key: key.split('|')[1], rows: list });
  for (const [key, list] of by((r) => (r.passage ? plain(r.passage).slice(0, 400) : null))) { const places = new Set(list.map((i) => `${rows[i].group}|${rows[i].set}`)); if (places.size > 1) out.passages.push({ key: key.slice(0, 80), rows: list }); }
  for (const [key, list] of by((r) => (r.item.type === 'choice' ? r.item.options.map(plain).sort().join(' / ') : null))) if (list.length >= 15) out.options.push({ key, rows: list });
  for (const list of by((r) => (r.test ? r.group : null)).values()) for (let n = 0; n < list.length; n++) for (let m = n + 1; m < list.length; m++) {
    const [i, j] = [list[n], list[m]];
    if (!alone[i] || !alone[j]) continue;
    const score = jaccard(info[i].content, info[j].content), sameRule = info[i].key === info[j].key && info[i].key.length > 2 && rows[i].item.sk?.[0] === rows[j].item.sk?.[0];
    if (score >= 0.5 || sameRule) out.inTest.push({ a: i, b: j, score: Math.round(score * 100) / 100 });
  }
  // The same line with other answers is still the same task for the one who remembers it.
  for (const [key, list] of by((r, i) => { const q = alone[i] && r.item.type === 'choice' ? plain(r.item.q) : ''; return q.split(' ').length >= 4 ? q : null; })) if (list.length > 1 && new Set(list.map((i) => info[i].text)).size > 1) out.stems.push({ key, rows: list });
  // One trap of the extra word («discuss about») in several variants: the third time it is learnt by heart.
  const base = (w) => stem(w).replace(/s+$/, ''); // discuss, discussed
  const trap = (side) => (r, i) => {
    if (!r.test || r.topic !== 'b9-b18' || r.item.type !== 'write') return null;
    const w = plain(r.item.q).split(' '), at = w.indexOf(info[i].key), near1 = w[at + side];
    return at < 0 || !near1 || (FUNC.has(near1) && side > 0) ? null : side < 0 ? `${base(near1)} [${info[i].key}]` : `[${info[i].key}] ${base(near1)}`;
  };
  for (const side of [-1, 1]) for (const [key, list] of by(trap(side))) if (list.length > 2) out.traps.push({ key, rows: list });
  const mixed = (i, j) => Boolean(rows[i].test) !== Boolean(rows[j].test);
  for (const c of [...out.exact, ...out.passages, ...out.stems]) if (new Set(c.rows.map((i) => Boolean(rows[i].test))).size > 1) out.leak.push({ key: c.key, rows: c.rows });
  for (const p of [...out.near, ...out.paraphrase]) if (mixed(p.a, p.b)) out.leak.push({ key: info[p.a].text, rows: [p.a, p.b] });
  for (const k of ['templates', 'options']) out[k].sort((a, b) => b.rows.length - a.rows.length);
  return out;
}

/** Rows of the published files of an exam (topics and tests). */
export const rowsOf = (files) => files.flatMap((f) => (f.sections ?? f.sets ?? []).flatMap((g, n) => g.items.map((item) => ({ group: f.id, test: Boolean(f.sections), set: g.id ?? n, topic: f.sections ? g.topic : f.id, id: item.id, item, passage: item.passage != null ? g.passages?.[item.passage]?.text ?? null : null }))));
export const KINDS = { leak: 'Есть и в вариантах, и в тренировке', exact: 'Одинаковые', near: 'Почти одинаковые', paraphrase: 'Похожие по смыслу', inTest: 'Похожие внутри варианта', stems: 'Одна реплика, разные ответы', traps: 'Одна ловушка в трёх и более вариантах', passages: 'Один текст в разных местах', templates: 'Один шаблон', options: 'Один набор вариантов ответа' };
