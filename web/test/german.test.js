import {it,expect} from 'vitest';
import {createStorage} from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import guard from '../src/views/onboarding/guard.js';
import {loadWords,levels} from '../src/views/german/lex.js';
import {plan} from '../src/views/german/Session.jsx';
it('persists and merges German progress without touching English',async()=>{
 const storage=createStorage({memory:true});
 store.__resetStore({storage});
 const id='Haus:noun';
 store.updateGerman(id,{saved:true});
 const entry=store.pendingEntries().find(x=>x.key==='de:'+id);
 expect(entry.value.saved).toBe(true);
 await store.flush();
 store.__resetStore({storage});
 await store.load();
 expect(store.german.value.get(id).saved).toBe(true);
 expect(store.applyRemote({...entry,updatedAt:entry.updatedAt-1})).toBe(false);
 expect(store.applyRemote({...entry,updatedAt:entry.updatedAt+1,value:{tries:3}})).toBe(true);
 expect(store.german.value.get(id).tries).toBe(3);
 expect(store.progress.value.size).toBe(0);
 expect(store.reviews.value).toEqual([]);
});
it('keeps new learners in their chosen course',()=>{
 const route={path:'/'};
 expect(guard({route,settings:{course:'de'}})).toBe('/de');
 expect(guard({route,settings:{course:'en'}})).toBe('/onboarding');
});
it('packs distinct trilingual entries and schedules reviews first',async()=>{
 const words=await loadWords();
 expect(new Set(words.map(w=>w.id)).size).toBe(words.length);
 expect(words.every(w=>w.en&&w.ru&&w.de&&levels.includes(w.level))).toBe(true);
 const last=words.at(-1);
 const progress=new Map([[last.id,{card:{due:'2020-01-01'}}]]);
 expect(plan(words,progress,'A1',10,'daily')[0]).toBe(last);
 expect(plan(words,progress,'A1',10,'article').every(w=>w.art)).toBe(true);
 expect(plan(words,progress,'A1',10,'test')).toHaveLength(30);
});
