import {it,expect} from 'vitest';
import {render} from 'preact';
import {act} from 'preact/test-utils';
import {story,scenes,levels} from './reading.js';
import {schedule,goals,duration,diagnose} from './plan.js';
import {conversation} from './dialogues.js';
import {cue} from './voice.js';
import Path from './Path.jsx';
import {createStorage} from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import {addDays} from '../../lib/date.js';

it('fits daily budgets for an entire cycle and respects silence',()=>{
  const start='2026-03-01';
  for(let i=0;i<84;i++)for(const dailyMinutes of [5,10,15,20,30,45]){
    const {tasks,budget}=schedule({start},{dailyMinutes},addDays(start,i),true);
    expect(tasks).not.toContain('sound');
    expect(tasks.reduce((n,k)=>n+duration[k],0)).toBeLessThanOrEqual(budget);
    expect(budget).toBeLessThan(dailyMinutes);
  }
  expect(schedule({history:[{date:start,kind:'read',score:1}]},{},start).tasks).not.toContain('read');
});
it('matches a recently studied word, varies stories and increases complexity',()=>{
  const config={index:{byLemma:new Map([['wallet',['A2:wallet','A2']]]),col:{id:0,level:1}},items:new Map(),level:'A2',recent:['words:A2:wallet']};
  const first=story(config);
  expect(first.text).toContain('wallet');
  expect(story({...config,scores:[2,2,2]}).text.length).toBeGreaterThan(first.text.length);
  const seen=[];
  for(let turn=0;turn<scenes.length;turn++){
    const doc=story({...config,turn,seen});
    expect(seen).not.toContain(doc.title);seen.push(doc.title);
    for(const q of doc.questions)expect(q.options).toContain(q.answer);
  }
});
it('keeps dialogue branches playable at each level',()=>{
  for(const goal of Object.keys(goals))for(const level of levels)for(let n=0;n<12;n++){
    const doc=conversation(goal,n,level);
    expect(doc.questions[1].fallback).toBeTruthy();
    for(const q of doc.questions)expect(q.options).toContain(q.answer);
  }
});
it('distinguishes mistakes without grading empty answers',()=>{
  for(const [a,b,result] of [['the book','a book','article'],['I am','am I','order'],['in','on','prep'],['play','plays','agreement'],['','walk',null]])
    expect(diagnose(a,b,'Present Simple')).toBe(result);
});
it('rejects silence and detects dominant sound bands or syllables',()=>{
  expect(cue([],true)).toBeNull();
  const sound=Array(6).fill({power:.3,noise:.9,high:.9});
  expect(cue(sound,false)).toBe(0);
  expect(cue([...Array(5).fill({power:.4,noise:0}),...Array(5).fill({power:0}),...Array(4).fill({power:.18,noise:0})],true)).toBe(0);
});
it('branches on the restaurant reply and opens the report without sending it',async()=>{
  store.__resetStore({storage:createStorage({memory:true})});
  await store.load();
  store.updateSettings({level:'B1'});
  const root=document.createElement('div');
  document.body.appendChild(root);
  try{
    act(()=>render(<Path query={{kind:'talk'}}/>,root));
    const click=label=>act(()=>[...root.querySelectorAll('button')].find(x=>x.textContent===label).click());
    click('Could we have the bill?');
    expect(root.textContent).toContain('Does the soup contain nuts?');
    click('Дальше');
    expect(root.textContent).toContain('Please note that the soup contains nuts.');
    click('Сообщить об ошибке');
    expect(document.body.textContent).toContain('Отправить на проверку');
  }finally{render(null,root);root.remove();}
});
it('saves completed grammar practice to personal history',async()=>{
  store.__resetStore({storage:createStorage({memory:true})});
  await store.load();
  const root=document.createElement('div');
  try{
    const topic=diagnose('in','on','Prepositions');
    act(()=>render(<Path query={{kind:'fix',topic}}/>,root));
    expect(root.textContent).toContain('Предлоги');
    for(const answer of ['on','at','in']){
      act(()=>[...root.querySelectorAll('.path-answer')].find(x=>x.textContent===answer).click());
      act(()=>root.querySelector('.btn').click());
    }
    expect(store.theory.value.path.history.at(-1)).toMatchObject({kind:'fix',score:1});
  }finally{render(null,root);}
});
