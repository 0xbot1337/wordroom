// The learner's own books on this device: the texts, covers and chapters stay in IndexedDB, places and notes are synced.
import { createStore, del, get, set } from 'idb-keyval';
import { bookId } from '../../lib/book-marks.js';
import { owner } from './reader-state.js';
import { pages } from './import.js';

let db;
const store = () => (db ??= createStore('wordroom-library', 'books'));
const listKey = () => `${owner()}:list`, keyOf = (id) => `${owner()}:${id}`;
export const MAX_BOOKS = 30;

/** A parsed file as a book of pages: { bookId, title, author, chapters: [{ title, page }], pages, words }. */
export function makeBook({ title, author = '', cover = null, chapters }) {
  const all = [], list = [];
  for (const c of chapters) {
    if (!c.text.trim()) continue;
    list.push({ title: c.title, page: all.length });
    all.push(...pages(c.text));
  }
  if (!all.length) throw Error('Нет текста для чтения.');
  const text = all.flat().join('\n');
  return { bookId: bookId(text), title: title || 'Без названия', author, cover, chapters: list.length > 1 ? list : [], pages: all, words: text.split(/\s+/).length };
}
const about = ({ bookId: id, title, author, cover, pages: p, words }) => ({ id, title, author, cover, pages: p.length, words, added: Date.now() });

export const listBooks = async () => (await get(listKey(), store()).catch(() => null)) ?? [];
export const getBook = (id) => get(keyOf(id), store());
export async function addBook(book) {
  const list = (await listBooks()).filter((b) => b.id !== book.bookId);
  if (list.length >= MAX_BOOKS) throw Error(`На полке помещается ${MAX_BOOKS} книг. Удали прочитанную.`);
  await set(keyOf(book.bookId), book, store());
  await set(listKey(), [about(book), ...list], store());
  return book;
}
export async function removeBook(id) {
  await del(keyOf(id), store());
  await set(listKey(), (await listBooks()).filter((b) => b.id !== id), store());
}

/** TXT with headings «Chapter 1»: chapters, otherwise one part. */
export function splitChapters(text) {
  const lines = text.split(/\r?\n/), out = [];
  for (const l of lines) {
    if (/^\s*(chapter|part|book|kapitel|teil)\s+([ivxlc]+|\d+|[a-z]+)\b.{0,60}$/i.test(l)) out.push({ title: l.trim(), text: '' });
    else { if (!out.length) out.push({ title: 'Начало', text: '' }); out.at(-1).text += `${l}\n`; }
  }
  const full = out.filter((c) => c.text.trim());
  return full.length > 1 && full.length < 200 ? full : [{ title: '', text }];
}
export async function bookFromFile(file, readText) {
  const ext = file.name.toLowerCase().split('.').pop(), name = file.name.replace(/\.[^.]+$/, '');
  if (file.size > 60e6) throw Error('Файл больше 60 МБ. Возьми версию без картинок.');
  if (ext === 'epub') { const { readEpub } = await import('../../lib/epub.js'); const b = readEpub(new Uint8Array(await file.arrayBuffer())); return makeBook({ ...b, title: b.title || name }); }
  if (ext === 'pdf') { const { pdfText } = await import('../../lib/pdf-text.js'); const b = pdfText(new Uint8Array(await file.arrayBuffer())); return makeBook({ title: b.title || name, chapters: splitChapters(b.text) }); }
  return makeBook({ title: name, chapters: splitChapters(await readText(file)) });
}
