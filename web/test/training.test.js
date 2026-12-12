import { describe, it, expect } from 'vitest';
import { learningPlan, grammarNeeds, sentenceCheck } from '../src/lib/training.js';
import { phraseIndex, matchPhrase } from '../src/components/phrases.js';
import { ruleFor } from '../src/views/grammar/rules.js';

describe('personal practice',()=>{
  const day = n => new Date(2026, 0, 1+n, 12).getTime();
  const log = (...events) => events.map(([n,r])=>({k:'words:A1:cat', t:day(n), r}));
  it('counts only the first attempt per interval, never an immediate retry',()=>{
    const result=learningPlan(log([0,3],[7,1],[7,4],[32,3]),new Map(),day(91));
    expect(result.memory.map(b=>[b.ok,b.tested,b.due.length])).toEqual([[0,1,0],[1,1,0],[0,0,1]]);
    expect(result.mistakes).toHaveLength(0);
  });
  it('keeps mistakes after one retry and respects paused words',()=>{
    const rows=log([0,1],[1,3]);
    expect(learningPlan(log([0,1],[1,3],[2,4],[3,2]),new Map(),day(4)).mistakes).toHaveLength(0);
    expect(learningPlan(rows,new Map(),day(2)).mistakes).toHaveLength(1);
    expect(learningPlan(rows,new Map([[rows[0].k,{status:'paused'}]]),day(2)).mistakes).toHaveLength(0);
  });
  it('points to the lowest scoring unfinished grammar skill first',()=>{
    expect(grammarNeeds({grammar:{one:{practice:{a:{ok:1,total:2}, b:{ok:0,total:3}, c:{ok:1,total:1}}}}}).map(x=>x.exercise)).toEqual(['b','a']);
    expect(ruleFor([{title:'Present Simple: когда употребляем'},{title:'Окончание -s / -es: правила написания'}],{title:'Present Simple'},{id:'01-1',title:'Add -s / -es / -ies'}).index).toBe(1);
    expect(ruleFor([{title:'Практика Past Simple'},{title:'Past Simple'},{title:'Future'}],{title:'Часть 2'},{title:'Past Simple'}).index).toBe(1);
  });
  it('checks whole tokens and inflections in personal sentences',()=>{
    expect(sentenceCheck('She made a decision today.', 'make a decision')).toBe('matched');
    expect(sentenceCheck('My catalogue is here.', 'cat')).toBe('missing');
  });
});
describe('multiword glossary',()=>{
  const index=phraseIndex({rows:[['c:make','make a decision','принять решение']]},{entries:[{id:'pv-give-up',en:'give up',ru:'сдаваться'}]});
  it('matches either end and handles a separable verb',()=>{
    for (const at of [0,2]) expect(matchPhrase(index,['made','a','decision'],at).rows[0].c).toBe('colloc');
    expect(matchPhrase(index,['gave','it','up'],2).split).toBe(true);
    expect(matchPhrase(index,['give',null,'up'],0)).toBeUndefined();
  });
});
