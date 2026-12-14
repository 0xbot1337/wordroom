import {it,expect} from 'vitest';
import {createSession,answer,wordProgress,current} from '../src/lib/session.js';
import {levels,loadWords} from '../src/views/german/lex.js';
import {materialBank} from '../src/views/german/materials.js';
import {catalog} from '../src/views/german/Texts.jsx';
import {rules} from '../src/views/german/rules.js';
import {activeCourses,courses} from '../src/lib/courses.js';

it('provides a rule and a separate example for each German grammar task',()=>{
 const tasks=catalog.filter(t=>t.kind==='grammar');
 expect(tasks.length).toBe(36);
 for(const {title,text} of tasks){
   expect(rules[title],title).toHaveLength(2);
   expect(rules[title][1]).not.toBe(text);
 }
});

it('keeps 30 distinct daily words when skipping, retrying or practising',()=>{
 let session=createSession({fresh:Array.from({length:30},(_,i)=>({id:String(i),c:'words'}))});
 expect(wordProgress(session).total).toBe(30);
 session=answer(session,{known:true}).session;
 expect(wordProgress(session)).toEqual({done:1,total:30,ratio:1/30});
 let failed=false;
 for(let i=0;i<180&&current(session);i++){
  const first=current(session).step==='intro';
  const prev=wordProgress(session);
  const retry=!first&&!failed;
  failed||=retry;
  session=answer(session,{correct:!retry}).session;
  expect(wordProgress(session).total).toBe(30);
  expect(wordProgress(session).done).toBe(prev.done+Number(first));
 }
 expect(wordProgress(session).done).toBe(30);
 expect(current(session)).toBeFalsy();
});
it('keeps planned languages disabled and provides exercises at each level',async()=>{
 expect(activeCourses.map(c=>c.id)).toEqual(['en','de']);
 expect(courses.find(c=>c.id==='he').dir).toBe('rtl');
 const words=await loadWords();
 for(const level of levels){
  expect(words.filter(w=>w.level===level&&w.p==='phrase'&&w.ex).length).toBeGreaterThanOrEqual(10);
  for(const kind of ['read','dialog','grammar']){
   const items=materialBank.filter(t=>t.level===level&&t.kind===kind);
   expect(items.length).toBeGreaterThanOrEqual(3);
   for(const t of items){
    expect(t.why).toBeTruthy();
    expect(new Set(t.options).size).toBe(3);
    expect(t.options).toContain(t.correct);
   }
  }
 }
});
