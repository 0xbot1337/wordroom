import {it,expect} from 'vitest';
import {render} from 'preact';
import {act} from 'preact/test-utils';
import {story,scenes,levels} from './reading.js';
import {schedule,goals,duration,diagnose} from './plan.js';
import {conversation,scripts} from './dialogues.js';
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
it('covers every title before repeating for every goal and level, including the inference task',()=>{
  expect(new Set(scenes.map(x=>x[0])).size).toBe(64);
  expect(new Set(scripts.map(x=>x[1])).size).toBe(48);
  for(const goal of Object.keys(goals))for(const level of levels){
    const seen=[];
    for(let n=0;n<scripts.length;n++){
      const d=conversation(goal,n,level,undefined,seen);
      expect(seen).not.toContain(d.title);
      seen.push(d.title);
      expect(d.questions).toHaveLength(['B2','C1','C2'].includes(level)?3:2);
      for(const q of d.questions){
        expect(q.line && q.hint).toBeTruthy();
        expect(new Set(q.options).size).toBe(level==='A1'?2:3);
        expect(q.options).toContain(q.answer);
      }
    }
  }
});
it('supports explicit library choices and fills all reading slots',()=>{
  for(const level of levels) for(const [picked] of scenes){
    const doc=story({items:new Map(),level,picked});
    expect(doc.title).toBe(picked);
    expect(doc.text).not.toMatch(/@|\ba [aeiou]\w+/i);
    for(const q of doc.questions){
      expect(new Set(q.options).size).toBe(level==='A1'?2:3);
      expect(q.options).toContain(q.answer);
    }
  }
  expect(conversation('life',0,'B2','Скидка за объём').title).toBe('Скидка за объём');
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
function spokenReply(root){
  expect(root.querySelector('.path-option')).toBeNull();
  act(()=>[...root.querySelectorAll('button')].find(x=>x.textContent==='Я ответил вслух').click());
}
function rateReply(root){
  for(const field of root.querySelectorAll('.path-rubric'))act(()=>field.querySelector('input').click());
}
it('branches on the restaurant reply and opens the report without sending it',async()=>{
  store.__resetStore({storage:createStorage({memory:true})});
  await store.load();
  store.updateSettings({level:'B1'});
  const root=document.createElement('div');
  document.body.appendChild(root);
  try{
    act(()=>render(<Path query={{kind:'talk'}}/>,root));
    const click=label=>act(()=>[...root.querySelectorAll('button')].find(x=>x.textContent===label || [...x.querySelectorAll("span")].some(s=>s.textContent===label)).click());
    expect(root.textContent).not.toContain('Does the soup contain nuts?');
    spokenReply(root);
    click('Could we have the bill?');
    expect(root.textContent).toContain('Does the soup contain nuts?');
    rateReply(root);
    click('Дальше');
    expect(root.textContent).toContain('Please note that the soup contains nuts.');
    click('Сообщить об ошибке');
    expect(document.body.textContent).toContain('Отправить на проверку');
  }finally{render(null,root);root.remove();}
});
it('accepts number keys once, protects text inputs and advances on Enter', async()=>{
  store.__resetStore({storage:createStorage({memory:true})});
  await store.load();
  const root=document.createElement('div');
  document.body.appendChild(root);
  const key=(key, target=document, repeat=false)=>act(()=>target.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,repeat})));
  try{
    act(()=>render(<Path query={{kind:'talk'}}/>,root));
    const input=document.createElement('input');
    root.appendChild(input);
    key('1');
    spokenReply(root);
    expect(root.querySelector('.path-option kbd').textContent).toBe('1');
    key('1',input);
    key('1',document,true);
    expect(root.querySelector('[data-grade="ok"]')).toBeNull();
    key('1');
    expect(root.querySelector('[aria-keyshortcuts="1"]').disabled).toBe(true);
    key('2');
    key('Enter');
    expect(root.textContent).toContain('Шаг 1');
    rateReply(root);
    key('Enter');
    expect(root.textContent).toContain('Шаг 2');
    spokenReply(root);
    expect(root.querySelector('[aria-keyshortcuts="1"]').disabled).toBe(false);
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
      act(()=>[...root.querySelectorAll('.path-answer')].find(x=>x.querySelector("span")?.textContent===answer).click());
      act(()=>root.querySelector('.btn').click());
    }
    expect(store.theory.value.path.history.at(-1)).toMatchObject({kind:'fix',score:1});
  }finally{render(null,root);}
});
