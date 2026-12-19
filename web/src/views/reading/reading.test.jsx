import {it,expect,afterEach} from 'vitest';
import {zipSync,strToU8} from 'fflate';
import {passages} from './passages.js';
import {readFile,pages} from './import.js';
import {setContent,applyContent,material} from '../../lib/content.js';
import {applyTheme,resolvedTheme} from '../../lib/theme.js';
import {LEVELS} from '../../lib/labels.js';
afterEach(()=>setContent([]));
it('has two original texts per level, distinct options, stable keys and feedback',()=>{
  expect(new Set(passages.map(p=>p.id)).size).toBe(passages.length);
  for(const level of LEVELS)expect(passages.filter(p=>p.level===level).length).toBeGreaterThanOrEqual(2);
  for(const p of passages) {
    expect(p.paragraphs.length).toBeGreaterThanOrEqual(2);
    expect(p.questions.length).toBeGreaterThanOrEqual(2);
    for(const q of p.questions) {
      expect(new Set(q.choices).size).toBe(3);
      expect(q.choices[q.correct]).toBeTruthy();
      expect(q.explain).toBeTruthy();
    }
  }
  expect(passages[0].questions[0].choices[1]).toBe('The brother');
});
it('limits private documents, handles subtitles and long paragraphs',async()=>{
  expect(pages('hello '.repeat(4000)).length).toBeGreaterThan(10);
  expect(pages('a'.repeat(300001)).flat().join('').length).toBe(300001);
  expect(()=>pages('   ')).toThrow();
  expect(await readFile({name:'film.srt',size:10,text:()=> '1\n00 --> 01\nHello'})).toBe('Hello');
  await expect(readFile({name:'a.txt',size:3000000})).rejects.toThrow();
});
it('extracts Word paragraphs without rendering markup or external parts',async()=>{
  const xml='<w:document xmlns:w="urn:test"><w:p><w:r><w:t>Hello </w:t><w:t>&lt;there&gt;</w:t></w:r></w:p></w:document>';
  const bytes=zipSync({'word/document.xml':strToU8(xml),'word/header.xml':strToU8('ignored')});
  expect(await readFile({name:'a.docx',size:bytes.length,arrayBuffer:()=>bytes.buffer})).toBe('Hello <there>');
});
it('limits corrections to the chosen item, preserves identifiers and updates both dictionary directions',()=>{
  setContent([{scope:'word:w',original:'a',replacement:'b'},{scope:'reading:p1',original:'a',replacement:'c'}]);
  const data={words:[{id:'w',ru:'a',audio:'a'},{id:'a',ru:'a'}]};
  applyContent('levels/A1.json',data);
  expect(data.words).toEqual([{id:'w',ru:'b',audio:'a'},{id:'a',ru:'a'}]);
  const index={fields:['id','en','ru','level'],rows:[['w','word','a','a']]};
  applyContent('search.123.json',index);
  expect(index.rows[0]).toEqual(['w','word','b','a']);
  expect(material('reading:p1',{id:'a',paragraphs:['a']})).toEqual({id:'a',paragraphs:['c']});
});
it('persists vivid themes without leaking their palette to system mode',()=>{
  applyTheme('dark-pop');
  expect(document.documentElement.dataset.palette).toBe('dark-pop');
  expect(resolvedTheme('dark-pop')).toBe('dark');
  expect(localStorage.getItem('wr-theme')).toBe('dark-pop');
  applyTheme('system');
  expect(document.documentElement.dataset.palette).toBeUndefined();
});
