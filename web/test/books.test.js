import { describe, expect, it } from 'vitest';
import { strToU8, zipSync, zlibSync } from 'fflate';
import { readEpub, resolvePath } from '../src/lib/epub.js';
import { joinLines, pdfText, readCMap } from '../src/lib/pdf-text.js';
import { bookId, mergeBooks, withMark, withNote, withPlace, withoutNote } from '../src/lib/book-marks.js';
import { bookPlan, readingDays, readingSpeed } from '../src/lib/book-plan.js';
import { makeBook, splitChapters } from '../src/views/reading/books.js';

const epub = () => zipSync({
  mimetype: strToU8('application/epub+zip'),
  'META-INF/container.xml': strToU8('<container xmlns="urn:c"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'),
  'OPS/book.opf': strToU8('<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>The Lake</dc:title><dc:creator>Ann Reed</dc:creator></metadata><manifest><item id="n" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="a" href="text/one%201.xhtml" media-type="application/xhtml+xml"/><item id="b" href="text/two.xhtml" media-type="application/xhtml+xml"/><item id="c" href="cover.png" media-type="image/png" properties="cover-image"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>'),
  'OPS/toc.ncx': strToU8('<!DOCTYPE ncx PUBLIC "x" "y"><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap><navPoint><navLabel><text>Morning</text></navLabel><content src="text/one%201.xhtml#x"/></navPoint></navMap></ncx>'),
  'OPS/text/one 1.xhtml': strToU8('<?xml version="1.0"?><html><head><title/></head><body><h1>1</h1><p>It was <i>early</i>.</p><p>Nobody spoke.</p><script>alert(1)</script></body></html>'),
  'OPS/text/two.xhtml': strToU8('<html><body><h2>Evening</h2><p>The lake was dark.</p></body></html>'),
  'OPS/cover.png': new Uint8Array([1, 2, 3]),
});

describe('own books', () => {
  it('EPUB: title, author, chapters in order, no scripts', () => {
    const b = readEpub(epub());
    expect([b.title, b.author, b.cover?.size]).toEqual(['The Lake', 'Ann Reed', 3]);
    expect(b.chapters).toEqual([{ title: 'Morning', text: '1\nIt was early.\nNobody spoke.' }, { title: 'Evening', text: 'Evening\nThe lake was dark.' }]);
    const book = makeBook(b);
    expect(book.chapters.map((c) => c.page)).toEqual([0, 1]);
    expect(resolvePath('a/b/', '../c.html#x')).toBe('a/c.html');
    expect(() => readEpub(zipSync({ 'a.txt': strToU8('x') }))).toThrow();
  });

  it('PDF: compressed pages, text by codes, hyphens and page numbers', () => {
    const content = 'BT /F1 12 Tf 50 700 Td (The old boat was slow, but it carried every-) Tj 0 -14 Td (one across the lake.) Tj 0 -40 Td [(No)-20(body)-300(spoke \\(at all\\) that long and windy evening.)] TJ 0 -14 Td <0102> Tj ET BT 300 20 Td (7) Tj ET';
    const z = zlibSync(strToU8(content)), head = strToU8(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>endobj\n5 0 obj<</Type/Font>>endobj\n4 0 obj<</Length ${z.length}/Filter/FlateDecode>>stream\n`), tail = strToU8('\nendstream endobj\ntrailer<</Root 1 0 R>>');
    const bytes = new Uint8Array(head.length + z.length + tail.length);
    bytes.set(head); bytes.set(z, head.length); bytes.set(tail, head.length + z.length);
    const { text } = pdfText(bytes);
    expect(text).toContain('it carried everyone across the lake.\nNobody spoke (at all) that long and windy evening.');
    expect(text).not.toMatch(/7/);
    expect(() => pdfText(strToU8('hello'))).toThrow('Это не PDF');
    expect(() => pdfText(strToU8('%PDF-1.4\n1 0 obj<</Type/Page>>endobj'))).toThrow('скан');
  });

  it('ToUnicode maps and paragraphs', () => {
    const m = readCMap('begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0003> <0020> <0010> <00660069> endbfchar 1 beginbfrange <0024> <0026> <0041> endbfrange');
    expect([m.size, m.map.get(3), m.map.get(16), m.map.get(38)]).toEqual([2, ' ', 'fi', 'C']);
    expect(joinLines([['He was', 'tired.', '', 'Then he slept.', '12']])).toBe('He was tired.\nThen he slept.');
  });

  it('chapters of a plain text', () => {
    expect(splitChapters('Chapter 1\nHello.\nChapter II\nBye.').map((c) => c.title)).toEqual(['Chapter 1', 'Chapter II']);
    expect(splitChapters('Part of me agreed. That is how a long sentence that begins with the word goes on and on.')).toHaveLength(1);
  });

  it('places and notes of two devices are joined, a removed one does not come back', () => {
    const id = bookId('text'), book = { bookId: id, title: 'T', pages: [1, 2, 3] };
    let a = withPlace({}, book, 1, 10);
    a = withNote(a, id, { page: 1, quote: 'q', key: 'n1' }, 11);
    a = withMark(a, id, 2, 12);
    let b = withPlace(a, book, 2, 20);
    b = withoutNote(b, id, 'n1', 21);
    b = withMark(b, id, 2, 22);
    const both = mergeBooks(a.books, b.books)[id];
    expect([both.p, both.notes, both.marks]).toEqual([2, [], {}]);
    expect(withMark(b, id, 2, 30).books[id].marks).toEqual({ 2: 30 });
    expect(mergeBooks({ bad: {} }, null)).toEqual({});
  });

  it('what fifty words change', () => {
    const rows = [['A1:the', 'A1', 80], ['B2:x', 'B2', 15], ['B2:y', 'B2', 4], ['B2:z', 'B2', 1]];
    const plan = bookPlan(rows, new Map([['words:B2:z', { status: 'learning' }]]), 'B1', 1);
    expect(plan).toMatchObject({ unique: 4, known: 81, after: 96, unknown: 2 });
    expect(plan.words[0][0]).toBe('B2:x');
    expect([readingDays(4000, 100), readingSpeed({}, 'A2'), readingSpeed({ d: { reading: [1200, 600000] } }, 'A2')]).toEqual([2, 75, 120]);
  });
});
