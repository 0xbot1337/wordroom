import {it,expect} from 'vitest';
import {catalog} from '../src/views/german/Texts.jsx';
import {analyse} from '../src/views/german/morphology.js';
import {loadWords} from '../src/views/german/lex.js';
import {readingPages} from '../src/views/german/personalReading.js';
it('resolves articles and contractions across the German reading syllabus',async()=>{
 const words=await loadWords();
 const lessons=catalog.filter(t=>t.kind==='read');
 expect(lessons.length).toBeGreaterThanOrEqual(24);
 for (const {title,text} of lessons) {
   const tokens=analyse(text,words,title);
   expect(tokens.map(t=>t.text+t.after).join('')).toEqual(text.slice(tokens[0].index));
   for(const t of tokens.filter(t=>/^(der|die|das|den|dem|im|zum|zur|beim|am|vom|ins|ein|eine|einer)$/i.test(t.text))){
     expect(t.note?.ru,title+' / '+t.text).toBeTruthy();
   }
 }
});
it('does not truncate large documents',()=>{
 const raw='Auf dem Tisch liegt ein Buch. '.repeat(12000);
 expect(readingPages(raw).join('')).toBe(raw);
});