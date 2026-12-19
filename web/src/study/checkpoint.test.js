import {it,expect,beforeEach} from 'vitest';
import * as store from '../lib/store.js';
import {createStorage} from '../lib/storage.js';
import {createSession,answer,current} from '../lib/session.js';
import {checkpoint,draftForToday} from './checkpoint.js';
import {applyBackup,currentBackup,parseBackup} from '../views/library/backup.js';
import {sessionStats} from './engine.js';
import {gradeExercise} from '../views/grammar/GrammarPractice.jsx';
async function fresh(){store.__resetStore({storage:createStorage({memory:true})});await store.load()}
beforeEach(fresh);
it('restores two courses and route without credentials or duplication',async()=>{
 store.updateGerman('kennen:verb',{notes:{memory:'идея'},tries:5});
 store.updateTheory({grammar:{one:{practice:{e:{ok:1,total:1}}}},path:{start:'2026-01-01'},speaking:{demo:true}});
 store.updateSettings({deLevel:'B1'});
 store.updateItem('words','A1:you',{status:'known'});
 store.addReview({k:'words:A1:you',t:50,r:3,mode:'card',ms:20});
 store.setAuth({user:{id:5},token:'secret'});
 const file=JSON.stringify(currentBackup());
 expect(file).not.toContain('secret');
 await store.flush();await fresh();
 const parsed=parseBackup(file);
 expect(applyBackup(parsed)).toMatchObject({items:1,de:1,theory:true,reviews:1});
 await store.flush();await store.load();
 expect(store.german.value.get('kennen:verb').notes.memory).toBe('идея');
 expect(store.theory.value.path.start).toBe('2026-01-01');
 expect(store.theory.value.grammar.one.practice.e.ok).toBe(1);
 expect(store.theory.value.speaking.demo).toBe(true);
 expect(store.settings.value.deLevel).toBe('B1');
 expect(applyBackup(parsed)).toMatchObject({items:0,de:0,reviews:0});
});
it('keeps quiet mode, task and mistakes across reload and stops on two misses',async()=>{
 let s=createSession({fresh:[{c:'words',id:'A1:you'}]});
 s=answer(s,{correct:true}).session;
 s=answer(s,{correct:false}).session;
 checkpoint(s,{quiet:true,id:'test'});
 await store.flush(); await store.load();
 expect(draftForToday().session).toEqual(s);
 expect(draftForToday().quiet).toBe(true);
 const last=answer(draftForToday().session,{correct:false});
 expect(current(last.session)).toBeNull();
 expect(sessionStats(last.session)).toMatchObject({deferred:1,learned:0,answers:2,corrections:1});
 store.setAuth({user:{id:15}});
 expect(draftForToday()).toBeNull();
});
it('does not score unanswered grammar items',()=>{
 const ex={kind:'items',items:Array.from({length:12},()=>({q:'___',answers:['a']}))};
 expect(gradeExercise(ex,{picks:{},vals:{3:['a'],2:[' ']}})).toEqual({3:true});
});
