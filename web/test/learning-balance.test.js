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
