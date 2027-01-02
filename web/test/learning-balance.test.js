import {it,expect} from 'vitest';
import {balanceFor,evidence} from '../src/lib/balance.js';
import {createSession} from '../src/lib/session.js';
import {gaps} from '../src/views/admin/Quality.jsx';

it('balances reviews and preserves silent mode',()=>{
  const reviews=Array.from({length:20},(_,i)=>({c:'words',id:String(i)}));
  for (const activeShare of [0,25,50,100]){
    const {queue}=createSession({reviews,activeShare,info:()=>({hasAudio:false})});
    expect(queue.filter(e=>e.step==='recall')).toHaveLength(activeShare/5);
    expect(queue.filter(e=>e.step==='recognition')).toHaveLength(20-activeShare/5);
  }
});
it('balances automatically with sufficient practice and separates evidence',()=>{
  const rows=Array.from({length:15},(_,t)=>({k:'words:a',mode:'choice',t,r:4}));
  expect(balanceFor({},[])).toBeUndefined();
  expect(balanceFor({},rows)).toBe(75);
  expect(balanceFor({activeShare:0},rows)).toBe(0);
  expect(evidence([...rows,{...rows[0],r:1,t:16}]).choice).toEqual({n:1,ok:0});
});
it('detects missing fields and flags spelling duplicates for review',()=>{
  const word={id:'a',en:'sun',level:'A1',ru:'солнце',ex:'The sun is out.',exRu:'Светит солнце.'};
  expect(gaps([word])).toHaveLength(0);
  expect(gaps([word,{...word,id:'b',en:'Sun',exRu:''}])[0].reasons).toEqual(['перевод примера','возможный повтор']);
});

it('reserves production for words recognised but not yet recalled without shifting due order',async()=>{
  const {vocabularyProfile}=await import('../src/lib/balance.js');
  const log=[{k:'words:b',t:1,mode:'choice',r:3},{k:'words:b',t:2,mode:'type',r:1},{k:'words:a',t:2,mode:'type',r:4}];
  const {bridge}=vocabularyProfile(log);
  expect([...bridge]).toEqual(['words:b']);
  const reviews=['a','b'].map(id=>({id,c:'words'}));
  const result=createSession({reviews,activeShare:50,bridge,info:()=>({hasAudio:false})});
  expect(result.queue.map(q=>[q.id,q.step])).toEqual([['a','recognition'],['b','recall']]);
});

it('can omit common words from preparation without excluding them from coverage',async()=>{
  const {bookPlan}=await import('../src/lib/book-plan.js');
  const rows=[['a','A1',9],['b','A2',1]];
  const history=new Map([['words:b',{status:'new'}]]);
  const plan=bookPlan(rows,history,'A1',5,id=>id==='a'?'the':'forest');
  expect(plan.words).toEqual([rows[1]]);
  expect(plan.after).toBe(10);
});
