// The learner's words for Anki: a ready deck (.apkg) and lines to paste. The progress of Wordroom is not carried over:
// the cards come as new, Anki plans them itself.
import { writeSqlite } from '../../lib/sqlite-write.js';

const DECK = 1735400000001, MODEL = 1735400000002; // the same ids in every export: a second import updates the deck
const FIELDS = ['Word', 'Translation', 'Transcription', 'Example', 'Example translation', 'Wordroom id'];
const html = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\x1f/g, ' ');

/** Rows [en, ru, ipa, ex, exRu, key] of started, marked and own words. */
export function ankiRows(items, lookup = () => null) {
  return [...items]
    .filter((p) => p.c === 'custom' || (p.status && p.status !== 'new') || p.fav || p.hard || p.card)
    .map((p) => {
      const d = p.c === 'custom' ? p : lookup(`${p.c}:${p.id}`);
      return d?.en && [d.en, d.ru ?? '', d.ipa ?? '', d.ex ?? d.example ?? '', d.exRu ?? '', `${p.c}:${p.id}`];
    })
    .filter(Boolean)
    .sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }));
}

/** Tab-separated lines with the header Anki reads itself (Import file or paste into a .txt). */
export const ankiText = (rows) => ['#separator:tab', '#html:false', '#notetype:Basic', '#deck:Wordroom', '#columns:Front\tBack',
  ...rows.map(([en, ru, ipa, ex, exRu]) => [en, [ru, ipa, ex, exRu].filter(Boolean).join(' · ')].map((v) => String(v).replace(/[\t\r\n]+/g, ' ')).join('\t'))].join('\n');

async function checksum(text) {
  const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return new DataView(hash).getUint32(0);
}

const template = (name, ord, front, back) => ({ name, ord, qfmt: front, afmt: `{{FrontSide}}<hr id="answer">${back}`, bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0 });
const MORE = '{{#Example}}<p class="ex">{{Example}}<br><small>{{Example translation}}</small></p>{{/Example}}';
const deck = (id, name, now) => ({ id, name, mod: now, usn: -1, desc: '', dyn: 0, conf: 1, collapsed: false, browserCollapsed: false, extendNew: 0, extendRev: 50, newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] });

/** The collection of the deck as SQLite bytes (Anki's schema 11, which every version imports). */
export async function ankiCollection(rows, now = Date.now()) {
  const sec = Math.floor(now / 1000);
  const model = {
    id: MODEL, name: 'Wordroom', type: 0, mod: sec, usn: -1, sortf: 0, did: DECK, tags: [], vers: [],
    tmpls: [
      template('English → Russian', 0, '<b>{{Word}}</b><br><small>{{Transcription}}</small>', `{{Translation}}${MORE}`),
      template('Russian → English', 1, '{{Translation}}', `<b>{{Word}}</b><br><small>{{Transcription}}</small>${MORE}`),
    ],
    flds: FIELDS.map((name, ord) => ({ name, ord, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] })),
    css: '.card { font-family: sans-serif; font-size: 22px; text-align: center; } .ex { font-size: 18px; } small { opacity: .7; }',
    latexPre: '', latexPost: '', latexsvg: false, req: [[0, 'any', [0, 2]], [1, 'any', [1]]],
  };
  const conf = { nextPos: rows.length + 1, estTimes: true, activeDecks: [1], sortType: 'noteFld', timeLim: 0, sortBackwards: false, addToCur: true, curDeck: 1, newBury: true, newSpread: 0, dueCounts: true, curModel: String(MODEL), collapseTime: 1200 };
  const dconf = { 1: { id: 1, name: 'Default', mod: 0, usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, dyn: false,
    new: { bury: true, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 7], order: 1, perDay: 20, separate: true },
    rev: { bury: true, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, minSpace: 1, perDay: 200 },
    lapse: { delays: [10], leechAction: 0, leechFails: 8, minInt: 1, mult: 0 } } };
  const sums = await Promise.all(rows.map((r) => checksum(html(r[0]))));
  const notes = rows.map((r, i) => [now + i, [null, `wordroom-${r[5]}`, MODEL, sec, -1, '', r.map(html).join('\x1f'), html(r[0]), sums[i], 0, '']]);
  const cards = rows.flatMap((r, i) => [0, 1].filter((ord) => r[ord ? 1 : 0]).map((ord) => [now + i * 2 + ord, [null, now + i, DECK, ord, sec, -1, 0, 0, i + 1, 0, 0, 0, 0, 0, 0, 0, 0, '']]));
  const index = (name, table, columns, at) => ({ name, sql: `CREATE INDEX ${name} on ${table} (${columns})`, columns: at });
  return writeSqlite([
    { name: 'col', sql: 'CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null)',
      rows: [[1, [null, sec, now, now, 11, 0, 0, 0, JSON.stringify(conf), JSON.stringify({ [MODEL]: model }), JSON.stringify({ 1: deck(1, 'Default', sec), [DECK]: deck(DECK, 'Wordroom', sec) }), JSON.stringify(dconf), '{}']]] },
    { name: 'notes', sql: 'CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null)',
      rows: notes, indexes: [index('ix_notes_usn', 'notes', 'usn', [4]), index('ix_notes_csum', 'notes', 'csum', [8])] },
    { name: 'cards', sql: 'CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null)',
      rows: cards, indexes: [index('ix_cards_usn', 'cards', 'usn', [5]), index('ix_cards_nid', 'cards', 'nid', [1]), index('ix_cards_sched', 'cards', 'did, queue, due', [2, 7, 8])] },
    { name: 'revlog', sql: 'CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null)',
      rows: [], indexes: [index('ix_revlog_usn', 'revlog', 'usn', [2]), index('ix_revlog_cid', 'revlog', 'cid', [1])] },
    { name: 'graves', sql: 'CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null)', rows: [] },
  ]);
}

/** The .apkg file: a zip with the collection and an empty list of media. */
export async function ankiPackage(rows, now = Date.now()) {
  const { zipSync, strToU8 } = await import('fflate');
  return zipSync({ 'collection.anki2': await ankiCollection(rows, now), media: strToU8('{}') });
}
