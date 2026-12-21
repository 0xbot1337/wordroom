import {it,expect,afterEach} from 'vitest';
import {setAdditions} from './additions.js';
import {configureData,getLevel,getSearch,resolveWord,findLemma} from './data.js';
import {guides,contextClues,compareSenses} from '../study/context-guides.js';
import {alignedIndex,requestSenses} from '../../../pipeline/src/lib/sense-match.js';
import {applyEnrich} from '../../../pipeline/src/lib/enrich.js';
afterEach(()=>setAdditions([]));
it('resolves approved submissions even beyond the last static detail chunk',async()=>{
 const data={
  'manifest.json':{version:1,levels:['B1'],files:{levels:{B1:'levels/B1.json'},details:{B1:[]},search:'search.json'}},
  'levels/B1.json':{level:'B1',words:[{id:'B1:base',en:'base'}]},
  'search.json':{fields:['id','en','ru','level','pos','ix'],rows:[['B1:base','base','основа','B1','noun',0]]}
 };
 configureData({base:'http://local/',fetch:async url=>({ok:true,json:async()=>structuredClone(data[url.replace('http://local/','')])})});
 const word={id:'B1:community-42',en:'sundial',ru:'солнечные часы',pos:'noun',level:'B1',details:{examples:[{en:'Look at the sundial.',ru:'Посмотри на солнечные часы.'}]}};
 setAdditions([word]);
 expect((await findLemma('SunDial')).id).toBe(word.id);
 expect((await getSearch()).rows).toHaveLength(2);
 expect((await getLevel('B1')).words[0].id).toBe('B1:base');
 expect((await resolveWord(word.id,{details:true})).details).toEqual(word.details);
});
it('keeps linked contexts separate and grounded in sense examples',()=>{
 expect(guides.size).toBeGreaterThanOrEqual(26);
 for(const rows of guides.values()){
  expect(rows.length).toBeGreaterThan(1);
  for(const g of rows)expect(g.phrase && g.ru && g.link && g.ex && g.exRu).toBeTruthy();
 }
 const d={synonyms:['shore','lender'],coll:[{en:'river bank',ru:'берег реки'}]};
 expect(contextClues({def:'a lender',ex:[]},d,'bank').map(x=>x.en)).toEqual(['lender']);
 expect(contextClues({def:'land',ex:[{en:'Sit on the river bank.'}]},d,'bank').map(x=>x.en)).toEqual(['river']);
});
it('matches translated examples by definition and rejects ambiguous matches',()=>{
 const source=[{def:'seat'},{def:'chair'}];
 expect(alignedIndex(source[0],[source[0],source[0]])).toBe(-1);
 const result={[requestSenses]:source,senses:[{ru:'место',ex:'Take a seat.',exRu:'Садись.'},{ru:'стул'}]};
 const details={senses:[{def:'chair'},{def:'seat'},{def:'unknown'}]};
 applyEnrich({entries:[{en:'seat',details}],results:{get:()=>result}});
 expect(details.senses.map(s=>s.ru)).toEqual(['стул','место',undefined]);
 expect(details.senses[1].ex[0].ru).toBe('Садись.');
});
it('keeps reference meanings separate from focus exercises and keeps translated pairs together',()=>{
 const first={pos:'noun',def:'a financial institution',ru:'банк'};
 const other={pos:'noun',def:'the edge of a river',ex:[{en:'river bank'},{en:'Sit on the bank.',ru:'Сядь на берегу.'}]};
 const d={senses:[first],referenceSenses:[first,other]};
 const cards=compareSenses(d);
 expect(cards).toHaveLength(2);
 expect(cards[1].ex[0].ru).toBe('Сядь на берегу.');
 expect(d.senses).toHaveLength(1);
 expect(other.ex[0].en).toBe('river bank');
});

it('does not attach the legacy headword translation to a narrower definition',()=>{
 const result={[requestSenses]:[{pos:'noun',def:'a periodical'}],senses:[{ru:'номер журнала'}]};
 const details={senses:[{pos:'noun',def:'a periodical',ru:'вопрос'}]};
 applyEnrich({entries:[{id:'sample',en:'issue',lsrc:'wordroom',ru:'вопрос',details}],results:{get:()=>result}});
 expect(details.senses[0].ru).toBe('номер журнала');
});
