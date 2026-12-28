// EPUB → { title, author, cover, chapters: [{ title, text }] }. The markup is parsed as a document that is never shown.
import { strFromU8, unzipSync } from 'fflate';

const dir = (p) => p.slice(0, p.lastIndexOf('/') + 1);
export function resolvePath(base, href) {
  const parts = [];
  for (const x of (base + decodeURIComponent(href.split('#')[0])).split('/')) if (x === '..') parts.pop(); else if (x && x !== '.') parts.push(x);
  return parts.join('/');
}
const xml = (text) => new DOMParser().parseFromString(text.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/i, ''), 'application/xml');
const all = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const BLOCK = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'DIV', 'SECTION', 'TR', 'PRE', 'DD', 'DT', 'FIGCAPTION', 'BODY']);

export function htmlText(source) {
  const doc = new DOMParser().parseFromString(source.replace(/<\?xml[^>]*\?>/, '').replace(/<(title|script|style)\b[^>]*\/>/gi, ''), 'text/html');
  doc.querySelectorAll('script,style,nav,svg,sup a').forEach((n) => n.remove());
  const out = [];
  let line = '';
  const flush = () => { const t = line.replace(/\s+/g, ' ').trim(); if (t) out.push(t); line = ''; };
  const walk = (n) => {
    if (n.nodeType === 3) { line += n.data; return; }
    if (n.nodeType !== 1) return;
    const block = BLOCK.has(n.tagName) || n.tagName === 'BR';
    if (block) flush();
    n.childNodes.forEach(walk);
    if (block) flush();
  };
  if (doc.body) walk(doc.body);
  flush();
  return { heading: doc.querySelector('h1,h2,h3')?.textContent.replace(/\s+/g, ' ').trim() ?? '', text: out.join('\n') };
}

export function readEpub(bytes) {
  let size = 0;
  const files = unzipSync(bytes, { filter: (f) => { if (!/\.(xml|opf|ncx|x?html?|jpe?g|png|webp|gif)$/i.test(f.name) || f.originalSize > 24e6) return false; size += f.originalSize; if (size > 200e6) throw Error('Слишком большая книга.'); return true; } });
  const text = (p) => (files[p] ? strFromU8(files[p]) : '');
  if (/encryption/.test(Object.keys(files).join()) && !text('META-INF/container.xml')) throw Error('Книга защищена.');
  const root = all(xml(text('META-INF/container.xml')), 'rootfile')[0]?.getAttribute('full-path');
  if (!root || !files[root]) throw Error('Это не EPUB.');
  const opf = xml(text(root)), base = dir(root);
  const items = new Map(all(opf, 'item').map((n) => [n.getAttribute('id'), { path: resolvePath(base, n.getAttribute('href') ?? ''), type: n.getAttribute('media-type') ?? '', props: n.getAttribute('properties') ?? '' }]));
  const names = new Map();
  const ncx = [...items.values()].find((i) => /ncx/.test(i.type)), nav = [...items.values()].find((i) => /\bnav\b/.test(i.props));
  if (ncx) for (const p of all(xml(text(ncx.path)), 'navPoint')) {
    const src = all(p, 'content')[0]?.getAttribute('src'), label = all(p, 'text')[0]?.textContent.trim();
    if (src && label) { const path = resolvePath(dir(ncx.path), src); if (!names.has(path)) names.set(path, label); }
  }
  if (nav && !names.size) for (const a of new DOMParser().parseFromString(text(nav.path), 'text/html').querySelectorAll('nav a[href]')) { const path = resolvePath(dir(nav.path), a.getAttribute('href')); if (!names.has(path)) names.set(path, a.textContent.trim()); }
  const chapters = [];
  for (const ref of all(opf, 'itemref')) {
    const item = items.get(ref.getAttribute('idref'));
    if (!item || !files[item.path] || item === nav) continue;
    const doc = htmlText(text(item.path));
    if (!doc.text) continue;
    const title = names.get(item.path) ?? '';
    // A file without a name of its own goes on with the chapter before it.
    if (!title && chapters.length && !doc.heading) chapters.at(-1).text += `\n${doc.text}`;
    else chapters.push({ title: (title || doc.heading || `Часть ${chapters.length + 1}`).slice(0, 120), text: doc.text });
  }
  if (!chapters.length) throw Error('В книге нет текста.');
  const mark = all(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content');
  const pic = [...items.values()].find((i) => /cover-image/.test(i.props)) ?? items.get(mark) ?? [...items.values()].find((i) => /^image\//.test(i.type) && /cover/i.test(i.path));
  const cover = pic && files[pic.path] && /^image\/(jpeg|png|webp|gif)$/.test(pic.type) && files[pic.path].length < 3e6 ? new Blob([files[pic.path]], { type: pic.type }) : null;
  return { title: all(opf, 'title')[0]?.textContent.trim() ?? '', author: all(opf, 'creator').map((n) => n.textContent.trim()).slice(0, 2).join(', '), cover, chapters };
}
