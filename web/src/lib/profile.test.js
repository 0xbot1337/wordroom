import {it,expect} from 'vitest';
import * as store from './store.js';
import {createStorage} from './storage.js';
import {buildOptions} from '../study/distractors.js';
it('isolates two profiles on the same device including pending offline answers and drafts',async()=>{
 const storage=createStorage({memory:true});
 store.__resetStore({storage});await store.load();
 store.updateItem('words','guest',{status:'known'});
 const a={user:{id:5}},b={user:{id:6}};
 await store.switchProfile(a);
 expect(store.progress.value.size).toBe(0);
 store.updateItem('words','onlyA',{status:'known'});store.updateTheory({grammar:{de:1}});store.updateGerman('gut',{right:1});
 store.updateSettings({name:'Anna'});store.addReview({k:'words:onlyA',r:3,t:1});store.saveLesson({name:'A'});
 await store.switchProfile(null);
 expect(store.progress.value.size).toBe(1);expect(store.getItem('words','guest')).toBeTruthy();
 await store.switchProfile(b);
 expect(store.progress.value.size).toBe(0);expect(store.german.value.size).toBe(0);expect(store.lessonDraft.value).toBeNull();
 expect(store.pendingEntries()).toEqual([]);expect(store.settings.value.name).not.toBe('Anna');expect(store.theory.value.grammar).toEqual({});expect(store.reviews.value).toEqual([]);
 store.updateItem('words','onlyB',{fav:true});await store.flush();await store.load();
 expect(store.getItem('words','onlyB').fav).toBe(true);
 await store.switchProfile(a);
 expect(store.progress.value.size).toBe(1);expect(store.getItem('words','onlyA').status).toBe('known');expect(store.german.value.get('gut').right).toBe(1);
 expect(store.lessonDraft.value.name).toBe('A');expect(store.settings.value.name).toBe('Anna');expect(store.reviews.value.length).toBe(1);
});
it('assigns a signed-out legacy log only to the last synced account',async()=>{
 const storage=createStorage({memory:true});
 await storage.setMany([['sync',{syncedUser:3}],['p:words:legacy',{status:'known'}]]);
 store.__resetStore({storage});await store.load();
 expect(store.progress.value.size).toBe(0);
 await store.switchProfile({user:{id:4}});expect(store.progress.value.size).toBe(0);
 await store.switchProfile({user:{id:3}});expect(store.progress.value.size).toBe(1);
});
it('prefers familiar distractors even with additional unseen candidates',()=>{
 const pool=['one','two','three','four','five','six'].map((en,i)=>({key:en,en,ru:en+'!',familiar:i<4}));
 expect(buildOptions(pool[0],pool).every(x=>x.item.familiar)).toBe(true);
});