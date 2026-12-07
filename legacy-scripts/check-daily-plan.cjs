const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const elements=new Map(),storage=new Map();
const makeNode=()=>({hidden:false,dataset:{},style:{},events:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},removeAttribute(){},addEventListener(type,handler){this.events[type]=handler},focus(){},querySelector(){return null},querySelectorAll(){return []},set innerHTML(v){this.markup=v},get innerHTML(){return this.markup||''}});
const document={hidden:false,getElementById(id){if(!elements.has(id))elements.set(id,makeNode());return elements.get(id)},querySelectorAll(){return []},addEventListener(){}};
let currentDay='2026-11-29';
class ClockDate extends Date{constructor(...args){super(...(args.length?args:[currentDay+'T12:00:00']))}}
const context={document,window:{scrollTo(){},dispatchEvent(){},addEventListener(){},speechSynthesis:{}},Intl,Date:ClockDate,Map,Set,console,CustomEvent:class{constructor(type,data){this.type=type;this.detail=data?.detail}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},setTimeout:()=>1,clearTimeout(){},requestAnimationFrame:()=>1};
vm.createContext(context);
const run=file=>vm.runInContext(fs.readFileSync('docs/'+file,'utf8'),context);
for(const file of ['memory-method.js','home-index.js','daily-plan.js','vocabulary.js','phrasal.js','lexicon.js','phrase-notes.js','image-materials.js'])run(file);
let plan=context.window.WORDROOM_PLAN;
const sets={words:context.window.WORDROOM_WORDS,phrasal:context.window.WORDROOM_PHRASAL.entries,images:context.window.WORDROOM_IMAGE_MATERIALS.entries};
const originalDetails={favorite:true,notes:{association:'Моя ассоциация'},tags:['мой тег']};
for(const [collection,items] of Object.entries(sets)){
 const records={
  [items[0].id]:{status:'known',mistakes:1,due:'2000-01-01'},
  [items[1].id]:{status:'learning',mistakes:2,reviewReason:'again',due:currentDay},
  [items[2].id]:{status:'review',reviewReason:'hard',due:'2026-11-30'},
  [items[3].id]:{status:'paused',mistakes:2,due:currentDay},
  [items[4].id]:{status:'learning',attempts:2,due:currentDay},
 };
 storage.set(plan.keys[collection],JSON.stringify({cards:records,details:{[items[0].id]:originalDetails},custom:[],level:collection==='words'?'B2':'all',limit:40,quizSize:30}));
 assert(!plan.candidates('new',collection).includes(items[0].id));
 assert(!plan.candidates('new',collection).includes(items[1].id));
 assert.equal(plan.candidates('review',collection).length,2);
 assert.equal(plan.candidates('review',collection)[0],items[1].id);
 assert.equal(plan.reviewPool(collection).length,3);
 assert(plan.reviewPool(collection).includes(items[2].id));
}
plan.configure('new',20);plan.configure('review',30);
for(const name of Object.keys(sets)){assert.equal(plan.summary('new',name).total,20);assert.equal(plan.summary('review',name).limit,30);}
let source=fs.readFileSync('docs/app.js','utf8');
const last=source.lastIndexOf('  render();');
source=source.slice(0,last)+`window.TEST_PLAN={actions,nextCard,answerQuiz,answerRecall,savePersonalPractice,saveCard,movePlan,record,cloze,startCards,moveCard,get entry(){return planEntry()},get session(){return planSession},get quiz(){return quiz},get cards(){return cards},get words(){return words}};\n`+source.slice(last);
vm.runInContext(source,context);
let api=context.window.WORDROOM_STUDY,test=context.window.TEST_PLAN;
let cycles=0;
for(const collection of Object.keys(sets)){
 api.openPlan({kind:'new',collection});
 assert.equal(api.state().view,'cards');const id=api.state().plan.id;
 assert.equal(test.session.entries.length,20);
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="master-card"/g)||[]).length,1);
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="plan-prev"/g)||[]).length,1);
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="plan-next"/g)||[]).length,1);
 assert(!document.getElementById('content').innerHTML.includes('data-action="rate-card"'));
 test.actions.flip();assert(plan.reviewPool(collection).includes(id));assert(!plan.candidates('review',collection).includes(id));
 test.movePlan(-1);assert.equal(test.session,null);api.openPlan({kind:'new',collection});assert.equal(api.state().plan.id,id);
 test.nextCard('hard');assert.equal(api.state().view,'tests');assert.equal(api.state().plan.id,id);assert.equal(test.record(id).due,'2026-11-30');
 assert(plan.reviewPool(collection).includes(id));assert(!plan.candidates('review',collection).includes(id));
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="plan-prev"/g)||[]).length,1);
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="plan-next"/g)||[]).length,1);
 test.answerQuiz(id);test.movePlan(1);assert.equal(api.state().view,'spelling');assert.equal(api.state().plan.id,id);
 const word=test.words.find(w=>w.id===id);
 test.answerQuiz(word.en);test.movePlan(1);assert.equal(api.state().view,'sentences');assert.equal(api.state().plan.id,id);
 test.answerQuiz(test.quiz.questions[0].exercise.answer);assert(plan.complete(test.entry));
 test.movePlan(1);assert.equal(api.state().view,'cards');assert.notEqual(api.state().plan.id,id);
 test.movePlan(-1);assert.equal(api.state().view,'sentences');assert.equal(api.state().plan.id,id);assert(test.quiz.questions[0].answer.correct);
 api.closePlan();api.openPlan({kind:'new',collection});assert.notEqual(api.state().plan.id,id);assert.equal(api.state().view,'cards');
 const next=api.state().plan.id;
 const orderBefore=test.session.entries.map(entry=>entry.id),countBefore=plan.summary('new',collection).done;
 test.nextCard('again');assert.equal(test.record(next).due,currentDay);assert(plan.candidates('review',collection).includes(next));
 assert.equal(api.state().view,'tests');assert.equal(api.state().plan.id,next);
 assert.equal(test.session.entries.length,20);
 assert.deepEqual([...test.session.entries.map(e=>e.id)],[...orderBefore]);
 assert.equal(plan.summary('new',collection).done,countBefore);
 assert(!plan.candidates('new',collection).includes(next));
 api.closePlan();api.openPlan({kind:'new',collection});assert.equal(api.state().view,'tests');assert.equal(api.state().plan.id,next);
 const mistakesBefore=test.record(next).mistakes;
 test.movePlan(1);assert.equal(api.state().view,'spelling');assert.equal(api.state().plan.id,next);assert(test.entry.steps[1].skipped);assert.equal(test.quiz.questions[0].answer,undefined);
 test.quiz.questions[0].draft='draft before navigation';test.movePlan(1);assert.equal(api.state().view,'sentences');assert.equal(api.state().plan.id,next);
 test.movePlan(-1);assert.equal(test.quiz.questions[0].draft,'draft before navigation');assert.equal(test.quiz.questions[0].answer,undefined);
 test.answerQuiz(test.words.find(w=>w.id===next).en);assert(test.entry.steps[2].correct);assert(!test.entry.steps[2].skipped);
 test.movePlan(1);assert.equal(test.quiz.questions[0].answer,undefined);test.movePlan(1);assert.equal(api.state().view,'cards');assert.notEqual(api.state().plan.id,next);assert.equal(test.record(next).mistakes,mistakesBefore);
 const manualId=api.state().plan.id,recordBefore=test.record(manualId);
 test.movePlan(1);assert.equal(api.state().view,'tests');assert.equal(api.state().plan.id,manualId);assert(test.entry.steps[0].skipped);
 assert.equal(test.record(manualId).due,'2026-11-30');assert.equal(test.record(manualId).mistakes??0,recordBefore?.mistakes??0);
 assert(plan.reviewPool(collection).includes(manualId));assert(!plan.candidates('review',collection).includes(manualId));
 test.movePlan(-1);assert.equal(api.state().view,'cards');assert.equal(test.cards.entries[0].rated,false);
 test.nextCard('hard');assert.equal(api.state().view,'tests');assert.equal(test.entry.steps[0].value,'hard');assert(!test.entry.steps[0].skipped);
 test.movePlan(-1);assert.equal(api.state().view,'cards');
 assert(document.getElementById('content').innerHTML.includes('data-action="master-card"'));
 assert(!document.getElementById('content').innerHTML.includes('data-action="rate-card"'));
 const knownEntry=test.entry;test.nextCard('master');
 assert.equal(test.record(manualId).status,'known');assert(knownEntry.skipped);assert(knownEntry.steps.slice(1).every(step=>step===null));
 assert.equal(api.state().view,'cards');assert.notEqual(api.state().plan.id,manualId);
 assert(!plan.candidates('new',collection).includes(manualId));assert(!plan.candidates('review',collection).includes(manualId));
 api.openPlan({kind:'review',collection});assert(test.session.entries.length>=2);assert.equal(api.state().plan.id,sets[collection][1].id);
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="rate-card"/g)||[]).length,2);
 test.nextCard('master');assert.equal(test.record(sets[collection][1].id).status,'known');assert(!plan.candidates('review',collection).includes(sets[collection][1].id));
 const saved=JSON.parse(storage.get(plan.keys[collection]));assert.deepEqual(saved.details[sets[collection][0].id],originalDetails);assert.equal(saved.quizSize,30);assert.equal(saved.level,collection==='words'?'B2':'all');
 cycles++;
}
api.openPlan({kind:'new',collection:'words'});
let guard=0;
while(api.state().plan.id&&guard++<100){
 const stage=api.state().plan.step,id=api.state().plan.id,word=test.words.find(w=>w.id===id);
 if(stage===0){test.nextCard('hard');continue;}
 const question=test.quiz.questions[0];
 if(!question.answer)test.answerQuiz(stage===3?question.exercise.answer:question.typed?word.en:id);
 test.movePlan(1);
}
assert(guard<100);assert(!api.state().finished);assert.equal(api.state().plan.phase,'translation');assert.equal(plan.summary('new','words').remaining,0);assert.equal(plan.batch('new','words').entries.length,20);
api.closePlan();api.openPlan({kind:'new',collection:'words'});assert(!api.state().finished);assert.equal(plan.batch('new','words').entries.length,20);
test.movePlan(-1);assert.equal(api.state().view,'sentences');assert(test.quiz.questions[0].answer);test.movePlan(1);assert(!api.state().finished);
let queueCases=0;
for(const collection of Object.keys(sets)){
 api.open({collection,view:'cards',scope:'all'});test.startCards(test.words.slice(6,18),'free');
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="card-page"/g)||[]).length,2);
 assert.equal((document.getElementById('content').innerHTML.match(/data-action="rate-card"/g)||[]).length,2);
 const first=test.cards.entries[0].id;
 for(let i=0;i<4;i++){
  const id=test.cards.entries[test.cards.index].id;
  const remaining=test.cards.entries.slice(test.cards.index+1).map(e=>e.id);
  test.nextCard('again');
  assert.deepEqual([...test.cards.entries.slice(test.cards.index).map(e=>e.id)],[...remaining,id]);
  assert.equal(test.cards.entries.at(-1).id,id);assert.equal(test.cards.entries.at(-1).rated,false);
  test.moveCard(test.cards.entries.length-1-test.cards.index);
  assert.equal(test.cards.entries[test.cards.index].id,first);
  queueCases++;
 }
}
// Every built-in word can prepare a contextual question or use the safe fallback.
let missingContexts=0;
for(const collection of Object.keys(sets)){
 api.open({collection,view:'cards'});
 for(const word of test.words)if(!test.cloze(word))missingContexts++;
}
// Tomorrow's records become due on the next local calendar day.
api.closePlan();currentDay='2026-11-30';
for(const collection of Object.keys(sets)){assert(plan.candidates('review',collection).includes(sets[collection][2].id));assert.equal(plan.summary('new',collection).total,20);}
// Reloading the model restores settings and persisted batches.
run('daily-plan.js');plan=context.window.WORDROOM_PLAN;assert.equal(plan.settings().new,20);assert.equal(plan.settings().review,30);

const pick=(side,id)=>test.actions['translation-pick'](id,{dataset:{side}});
function finishPractice(){
 let steps=0;
 while(api.state().plan.id&&steps++<450)test.movePlan(1);
 assert(steps<450);assert.equal(api.state().plan.phase,'translation');
}
function finishTranslation(){
 let rounds=0;
 while(!api.state().finished&&rounds++<30){
  const state=test.session.translation,ids=state.ids.slice(state.round*5,state.round*5+5);
  for(const id of ids){if(state.pairs[id])continue;pick('en',id);pick('ru',id);}
  test.actions['translation-next']();
 }
 assert(rounds<30);assert(api.state().finished);
}
let translationCases=0;
currentDay='2026-12-01';plan.configure('new',10);plan.configure('review',10);
for(const collection of Object.keys(sets))for(const kind of ['new','review']){
 api.closePlan();api.openPlan({kind,collection});assert(test.session.entries.length>=2);
 const known=test.entry.id;test.nextCard('master');
 const studied=test.entry.id;test.movePlan(1);
 if(kind==='new'){
  assert(plan.reviewPool(collection).includes(studied));assert(!plan.candidates('review',collection).includes(studied));assert(!plan.candidates('new',collection).includes(studied));
  test.answerQuiz(test.quiz.questions[0].typed?test.words.find(w=>w.id===studied).en:studied);
  assert(plan.reviewPool(collection).includes(studied));assert(!plan.candidates('review',collection).includes(studied));
 }
 finishPractice();
 let state=test.session.translation;
 assert(!state.ids.includes(known));assert(state.ids.includes(studied));
 assert(state.ids.every(id=>test.session.entries.some(entry=>entry.id===id)));
 assert.equal(state.ids.length,test.session.entries.filter(entry=>!entry.skipped).length);
 assert(!api.state().finished);assert(plan.summary(kind,collection).translationPending);
 const round=state.round,foreign=test.words.find(w=>!state.ids.includes(w.id)).id;
 test.actions['translation-next']();assert.equal(state.round,round);assert(!api.state().finished);
 pick('en',foreign);assert.equal(state.selected,null);
 const current=state.ids.slice(0,5),first=current[0],head=id=>test.words.find(w=>w.id===id);
 const wrong=current.find(id=>head(id).ru!==head(first).ru&&head(id).en!==head(first).en);
 if(wrong){
  const mistakes=test.record(first)?.mistakes??0;
  pick('ru',wrong);pick('en',first);assert.equal(state.mistakes,1);assert.equal(Object.keys(state.pairs).length,0);
  assert.equal(test.record(first).mistakes,mistakes+1);assert.equal(test.record(first).due,currentDay);
  assert(plan.candidates('review',collection).includes(first));
 }
 pick('en',first);assert.equal(state.selected.id,first);
 const savedOrder=JSON.stringify({ids:state.ids,right:state.right});
 api.closePlan();api.openPlan({kind,collection});state=test.session.translation;
 assert.equal(JSON.stringify({ids:state.ids,right:state.right}),savedOrder);assert.equal(state.selected.id,first);
 pick('ru',first);assert.equal(state.pairs[first],first);
 const before=Object.keys(state.pairs).length;pick('en',first);assert.equal(Object.keys(state.pairs).length,before);assert.equal(state.selected,null);
 const sessionDate=test.session.date;
 api.closePlan();run('daily-plan.js');plan=context.window.WORDROOM_PLAN;api.openPlan({kind,collection});state=test.session.translation;
 assert.equal(test.session.date,sessionDate);assert.equal(state.pairs[first],first);
 finishTranslation();assert(!plan.summary(kind,collection).translationPending);
 assert(document.getElementById('content').innerHTML.includes('Проверка перевода пройдена'));
 api.closePlan();api.openPlan({kind,collection});assert(api.state().finished);
 const saved=JSON.parse(storage.get(plan.keys[collection]));assert.deepEqual(saved.details[sets[collection][0].id],originalDetails);
 translationCases++;
}
// Identical Russian labels must be interchangeable rather than produce arbitrary errors.
currentDay='2026-12-02';api.closePlan();api.openPlan({kind:'new',collection:'words'});finishPractice();
const duplicateState=test.session.translation,[a,b]=duplicateState.ids.slice(0,2),duplicateWord=test.words.find(w=>w.id===b),originalRu=duplicateWord.ru;
duplicateWord.ru=test.words.find(w=>w.id===a).ru;
pick('en',a);pick('ru',b);pick('ru',a);pick('en',b);
assert.equal(duplicateState.pairs[a],b);assert.equal(duplicateState.pairs[b],a);assert.equal(duplicateState.mistakes,0);
duplicateWord.ru=originalRu;finishTranslation();
// An already introduced New word must retain a later Repeat-tomorrow decision.
api.closePlan();api.openPlan({kind:'review',collection:'words'});const later=test.entry.id;test.nextCard('hard');assert.equal(test.record(later).due,'2026-12-03');
api.closePlan();api.openPlan({kind:'new',collection:'words'});assert.equal(test.record(later).due,'2026-12-03');assert(!plan.candidates('review','words').includes(later));
assert(plan.reviewPool('words').includes(later));
api.open({collection:'words',view:'cards',action:'review-pool'});assert(api.state().reviewPool);
assert(test.cards.entries.some(entry=>entry.id===later));assert.equal(test.cards.entries.length,plan.reviewPool('words').length);
assert(test.cards.entries.every(entry=>!['known','paused','new'].includes(test.record(entry.id)?.status)));
api.openPlan({kind:'new',collection:'words'});
// Previous completed New batches migrate once, preserving notes and preferences.
const legacy=plan.batch('new','words'),legacyId=legacy.entries.find(entry=>!entry.skipped).id;
delete legacy.entries.find(entry=>entry.id===legacyId).reviewIntroduced;plan.save();
api.closePlan();run('daily-plan.js');plan=context.window.WORDROOM_PLAN;
assert(plan.reviewPool('words').includes(legacyId));assert(plan.batch('new','words').entries.find(entry=>entry.id===legacyId).reviewIntroduced);
// General review membership has no date or daily-count cutoff, and Known removes it.
api.open({collection:'words',view:'cards',action:'review-pool'});const pooled=test.cards.entries[0].id;test.nextCard('master');assert(!plan.reviewPool('words').includes(pooled));
const persistent=plan.reviewPool('words').filter(id=>id!==pooled);currentDay='2026-12-20';run('daily-plan.js');plan=context.window.WORDROOM_PLAN;
assert(persistent.every(id=>plan.reviewPool('words').includes(id)));
// A delayed, blind recall grows the interval once; the following exercises do not.
const memoryChecks=require('./check-memory-method.cjs')();
let retrievalCases=0;
currentDay='2027-01-10';api.closePlan();plan.configure('review',5);
for(const collection of Object.keys(sets)){
 const selected=sets[collection].slice(30,34),[first,hinted,wrong,early]=selected;
 const saved=JSON.parse(storage.get(plan.keys[collection]));
 saved.cards=Object.fromEntries(selected.map(word=>[word.id,{status:'review',first:'2027-01-01',due:word===early?'2027-01-20':'2027-01-10',memory:{version:1,successes:1,interval:1,lapses:0,lastReview:'2027-01-09'}}]));
 saved.details[first.id]={...originalDetails,notes:{...originalDetails.notes,source:'Где встретил'}};
 storage.set(plan.keys[collection],JSON.stringify(saved));
 api.openPlan({kind:'review',collection});assert.equal(test.entry.id,first.id);
 assert(document.getElementById('content').innerHTML.includes('id="recall-form"'));
 const front=document.getElementById('content').innerHTML.split('data-card-face="front"')[1].split('data-card-face="back"')[0];
 assert(front.includes(`lang="ru">${first.ru}`));assert(!front.includes('class="pronounce"'));
 document.getElementById('content').events.input({target:{id:'recall-answer',value:'unfinished recall'}});
 api.closePlan();run('daily-plan.js');plan=context.window.WORDROOM_PLAN;
 api.openPlan({kind:'review',collection});assert.equal(test.entry.recall.draft,'unfinished recall');assert(!test.cards.turned);
 test.answerRecall(first.en);assert(test.entry.recall.answer.correct);assert(!test.entry.recall.answer.hinted);
 assert.equal(test.record(first.id).memory.interval,3);assert.equal(test.record(first.id).due,'2027-01-13');assert(test.cards.turned);
 test.savePersonalPractice(first.id,first.en,`In my life, I use ${first.en}.`);
 let stored=JSON.parse(storage.get(plan.keys[collection]));assert(stored.details[first.id].favorite);assert.deepEqual(stored.details[first.id].tags,originalDetails.tags);
 assert.equal(stored.details[first.id].notes.association,originalDetails.notes.association);assert.equal(stored.details[first.id].notes.source,'Где встретил');
 assert.equal(stored.details[first.id].notes.personalExample,`In my life, I use ${first.en}.`);
 assert(document.getElementById('content').innerHTML.includes('Запоминаем в связке'));
 test.movePlan(1);assert.equal(test.entry.steps[0].value,'recall');assert(!test.entry.steps[0].skipped);test.answerQuiz(first.id);test.movePlan(1);test.answerQuiz(first.en);test.movePlan(1);
 test.answerQuiz(test.quiz.questions[0].exercise.answer);assert.equal(test.record(first.id).memory.interval,3);assert.equal(test.record(first.id).due,'2027-01-13');
 test.movePlan(-1);test.movePlan(-1);test.movePlan(-1);assert(test.cards.turned);assert(test.entry.recall.answer.correct);
 test.answerRecall(first.en);assert.equal(test.record(first.id).memory.successes,2);
 test.movePlan(1);test.movePlan(1);test.movePlan(1);test.movePlan(1);assert.equal(test.entry.id,hinted.id);
 test.actions.flip();assert(test.entry.recall.revealed);test.answerRecall(hinted.en);
 assert(test.entry.recall.answer.hinted);assert.equal(test.record(hinted.id).memory.successes,1);assert.equal(test.record(hinted.id).due,'2027-01-10');
 test.nextCard('hard');assert.equal(test.record(hinted.id).due,'2027-01-11');assert.equal(test.record(hinted.id).memory.successes,0);
 test.movePlan(1);test.movePlan(1);test.movePlan(1);assert.equal(test.entry.id,wrong.id);
 test.answerRecall('wrong answer on purpose');assert(!test.entry.recall.answer.correct);assert.equal(test.record(wrong.id).due,currentDay);assert.equal(test.record(wrong.id).memory.successes,0);
 api.closePlan();api.open({collection,view:'cards',action:'review-pool'});
 const earlyIndex=test.cards.entries.findIndex(entry=>entry.id===early.id);test.moveCard(earlyIndex-test.cards.index);test.answerRecall(early.en);
 assert.equal(test.record(early.id).due,'2027-01-20');assert.equal(test.record(early.id).memory.successes,1);
 const firstIndex=test.cards.entries.findIndex(entry=>entry.id===first.id);test.moveCard(firstIndex-test.cards.index);
 assert.equal(test.cloze(first).sample.en,`In my life, I use ${first.en}.`);
 test.nextCard('master');assert(!plan.reviewPool(collection).includes(first.id));
 retrievalCases++;
}
assert.equal(retrievalCases,3);
// Context is stable within a day's exercise and rotates on later reviews.
api.closePlan();currentDay='2027-02-01';
const contextWord=sets.words[34],contextProgress=JSON.parse(storage.get(plan.keys.words));
contextProgress.cards={[contextWord.id]:{status:'review',first:'2027-01-01',due:'2027-02-01'}};
contextProgress.details[contextWord.id]={lexical:{examples:[{en:`I often use ${contextWord.en} at work.`,ru:'Я часто использую это на работе.'},{en:`We practise ${contextWord.en} at home.`,ru:'Мы практикуем это дома.'}]}};
storage.set(plan.keys.words,JSON.stringify(contextProgress));
const contexts=new Set();
for(let i=1;i<=7;i++){
 currentDay='2027-02-0'+i;api.openPlan({kind:'review',collection:'words'});
 test.movePlan(1);test.movePlan(1);test.movePlan(1);
 const exercise=test.quiz.questions[0].exercise;contexts.add(exercise.sample.en);
 assert.equal(test.cloze(contextWord).sample.en,exercise.sample.en);api.closePlan();
}
assert(contexts.size>1);
console.log(JSON.stringify({pass:true,retrievalCases,memoryChecks}));
console.log(JSON.stringify({pass:true,collections:cycles,missingContexts,queueCases,translationCases,checks:['new-only-unseen','new-cards-known-only','known-skips-all-exercises-including-legacy-ratings','review-and-free-ratings-preserved','new-without-known-in-general-review','general-pool-includes-future-and-correct-words','general-pool-persists-across-days','known-removes-from-general-pool','repeat-tomorrow-preserved','known-paused-excluded','independent-shared-limits','same-word-four-stages','unrestricted-next-and-back','first-back-returns-plan','skips-without-grading','drafts-and-feedback-preserved','unknown-to-end-in-free','unknown-repeats-without-cap','resume-mid-word','complete-full-batch-without-refill','tomorrow-calendar','notes-and-settings-preserved','final-matching-all-six-batches','wrong-pairs-must-be-corrected','matching-persistence-and-reload','known-excluded-from-matching','duplicate-translations-interchangeable','legacy-new-review-migration']}));
