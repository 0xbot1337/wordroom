import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { Button, Card, GlossText, AudioButton } from '../../components/index.js';
import { settings, theory, progress, reviews, updateTheory, lessonDraft, saveLesson } from '../../lib/store.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { dayKey } from '../../lib/date.js';
import { getSearch } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { stop } from '../../lib/speech.js';
import { recordActivity, setStatus } from '../../lib/study.js';
import { shuffle } from '../../study/text.js';
import { story, scenes } from './reading.js';
import { conversation, scripts } from './dialogues.js';
import { schedule, logBlock, drills, names, duration } from './plan.js';
import { contrasts } from './voice.js';
import Recorder from '../speaking/Recorder.jsx';
import Report from '../../components/Report.jsx';
import { listening, ListenButton } from './Listening.jsx';
import { Response, rated } from './Response.jsx';
import { prompts } from './transfer.js';
import './path.css';

function lesson(kind,data,{level,transfer},topic,picked){
  const n=data.counts?.[kind]||0;
  if(kind==='listen')return listening(n);
  if(kind==='transfer' && transfer){
    const [q,phrase,model]=prompts[transfer.id];
    return {title:'Вспомни слово через неделю',transfer,questions:[{q,phrase,model}]};
  }
  if(kind==='talk')return conversation(data.goal||'life',n,level,picked,data.seenTalk);
  if(kind==='fix'){
    const topics=Object.keys(drills);
    const category=topics.includes(topic)?topic:Object.keys(data.errors||{}).filter(k=>drills[k] && data.errors[k]>0).sort((a,b)=>data.errors[b]-data.errors[a])[0] || topics[n%topics.length];
    const [title,hint,...rows]=drills[category];
    return {title,category,questions:rows.map(([q,...options])=>({q,answer:options[0],hint,options:shuffle(options)}))};
  }
  if(kind==='sound'){
    const pair=contrasts[n%contrasts.length];
    const index=Math.floor(Math.random()*2);
    const stress=!!pair[5];
    const labels=pair.slice(2,4);
    return {title:stress?'Ударение в слове':'Похожие звуки',target:{index,labels,stress},pair,
      questions:[{q:stress?'На какой слог падает ударение в слове?':'Какой звук в начале слова?',line:pair[5+index]||pair[index],answer:labels[index],options:shuffle(labels),hint:pair[4]}]};
  }
}


// Self-ratings, assisted answers and listening discrimination are different evidence.
function complete(kind,doc,answers,rubrics,audio){
  const date=dayKey();
  const total=doc.questions.length;
  const ok=answers.filter((a,i)=>a===doc.questions[i].answer).length;
  const entry={date,kind,score:null};
  let result=names[kind]+' · верно '+ok+' из '+total;
  if(kind==='listen'){
    const {plays=0,voice,before}=audio;
    const answer=doc.questions[0].answer;
    entry.listening={title:doc.title,plays,voice,before:before?before===answer:null,withText:answers[0]===answer};
    if(before)entry.score=Number(before===answer);
    else {entry.kind='read';entry.task='listen';}
    result=(before?'На слух — '+(before===answer?'верно':'ошибка')+'. ':'Без оценки на слух. ')+
      'С текстом — '+(ok?'верно':'ошибка')+'.';
  } else if(kind==='transfer'){
    entry.word=doc.transfer.id;
    entry.rubrics=rubrics;
    result='Самооценка сохранена. Попыток — '+rubrics[0].length+'.';
  } else if(kind==='talk'){
    entry.rubrics=rubrics;
    entry.choices={ok,total};
    result='Выбор реплик · верно '+ok+' из '+total+'. Свои ответы ты оценил сам.';
  } else {
    entry.score=ok/total;
    if(kind==='sound')result='Различение на слух · '+(ok?'верно':'ошибка')+'. Произношение без оценки.';
  }
  updateTheory(t=>{
    const p=t.path||{};
    const errors={...p.errors};
    if(doc.category)errors[doc.category]=entry.score===1?Math.max(0,(errors[doc.category]||0)-2):Math.min(10,(errors[doc.category]||0)+1);
    const path={...logBlock(p,entry),errors};
    if(kind==='read')path.seen=[...(p.seen||[]).filter(t=>t!==doc.title),doc.title].slice(-scenes.length);
    if(kind==='talk')path.seenTalk=[...(p.seenTalk||[]).filter(t=>t!==doc.title),doc.title].slice(-scripts.length);
    if(doc.transfer)path.transfers={...p.transfers,[entry.word]:{firstSeen:doc.transfer.firstSeen,date,attempts:rubrics[0]}};
    return {path};
  });
  return result;
}

function Practice({kind,finish,quiet,topic,picked,block,patch}){
  const [base]=useState(()=>{
    const data=theory.peek().path||{};
    const plan=schedule(data,settings.peek());
    return {data,level:plan.level,started:Date.now(),content:block.doc||lesson(kind,data,plan,topic,picked)};
  });
  const reader=useAsync(async()=>{
    if(kind!=='read'||base.content)return null;
    const index=await getSearch().catch(()=>null);
    const {data,level}=base;
    return story({index,level,picked,items:progress.peek(),goal:data.goal,turn:data.counts?.read||0,
      seen:data.seen||[],recent:reviews.peek().slice(-30).map(x=>x.k),
      scores:(data.history||[]).filter(x=>x.kind==='read' && Number.isFinite(x.score)).map(x=>x.score*2)});
  },[]);
  const doc=base.content||reader.data;
  useLayoutEffect(()=>{if(doc && !block.doc)patch({doc});},[doc]);
  useEffect(()=>()=>stop(),[]);
  const {step=0,answers=[],rubrics=[],reply={},audio={}}=block;
  const question=doc?.questions[step],pick=answers[step];
  const last=step===doc?.questions.length-1;
  const transfer=kind==='transfer';
  const listen=kind==='listen';
  const sound=kind==='sound';
  const free=transfer || (kind==='talk' && step<2);
  const transcript=listen && (quiet || audio.transcript);
  const blind=listen && !transcript;
  const playable=!(sound||blind) || !!audio.plays;
  const choices=!!question?.options && playable && (!free||!!reply.mode);
  const feedback=!!pick && choices;
  const ready=(transfer || feedback) && (!free||rated(reply));
  const locked=useRef(false);
  const choose=a=>{
    if(!choices || pick || !question.options.includes(a))return;
    if(blind)patch({audio:{...audio,before:a,transcript:true}});
    else patch({answers:[...answers,a]});
  };
  const advance=()=>{
    if(!ready || locked.current)return;
    stop();
    const attempts=free?[...(reply.previous||[]),{mode:reply.mode,ratings:reply.ratings}]:null;
    const records=attempts?[...rubrics,attempts]:rubrics;
    if(!last){patch({step:step+1,reply:{},rubrics:records});return;}
    locked.current=true;
    const result=complete(kind,doc,answers,records,audio);
    const spent=Math.min(Date.now()-base.started,(duration[kind]+3)*60000);
    const spoken=records.flat().some(a=>a?.mode==='spoken'),written=records.flat().filter(a=>a?.mode==='written').length;
    const [skill,amount]=kind==='read'?['reading',doc.text?.split(/\s+/).length??0]:kind==='fix'?['grammar',doc.questions.length]
      :kind==='listen'?[audio.before?'listening':'reading',0]:kind==='sound'?['listening',0]:spoken?['speaking',0]:['writing',written];
    recordActivity(spent,{skill,amount});
    finish(result);
  };
  useHotkeys({
    ...Object.fromEntries((question?.options||[]).map((a,i)=>[i+1,()=>choose(a)])),
    Enter:()=>{if(!ready)return false;advance();},
  },{enabled:choices||ready});
  if(transfer && !doc)return <p role="status">Пока нет слов для проверки. Вернись через неделю после знакомства со словом.</p>;
  if(!doc)return <p role="status">{reader.error?'Не удалось подобрать текст. Выбери другое задание.':'Подбираем текст…'}</p>;
  const ok=answers.filter((a,i)=>a===doc.questions[i].answer).length;
  const line=question.fallback && answers[0]!==doc.questions[0].answer?question.fallback:question.line;
  const model=transfer?question.model:pick?question.answer:null;
  return <section class="path-stack">
    <h2>{doc.title}</h2>
    {doc.text && <>
      <div class="row"><strong>{doc.band}</strong><span class="muted">Из твоего словаря · {doc.familiar.length}</span>
      {!quiet && <AudioButton kind="sentence" text={doc.text}/>}</div>
      <GlossText class="path-story" as="p" text={doc.text} lang="en" focusable/>
      {!!doc.targets.length && <div class="row">Обрати внимание {doc.targets.map(t=><a key={t.id} target="_blank" rel="noopener" class="path-chip" href={'#/word/'+encodeURIComponent(t.id)}>{t.word} ↗</a>)}</div>}
    </>}
    {step>0 && kind==='talk' && <p class="path-reply" lang="en">{answers[step-1]}</p>}
    <div key={step} class="path-stack">
      <span class="muted">Шаг {step+1} из {doc.questions.length}</span>
      {(blind || sound) && !pick && <ListenButton line={line} turn={doc.turn} audio={audio} allowText={listen}
        patch={change=>patch({audio:{...audio,...change}})}/>}
      {transcript && <p>{audio.before?'Теперь ответь с текстом. Первую попытку сохраним отдельно.':'Чтение без оценки на слух'}</p>}
      {line && !blind && (!sound || pick) && <div class="path-line">
        <GlossText text={line} lang="en" focusable/>{!quiet && <AudioButton kind="sentence" text={line}/>}
      </div>}
      <strong>{question.q}</strong>
      {free && <Response quiet={quiet} reply={reply} patch={change=>patch({reply:{...reply,...change}})} model={model} phrase={question.phrase}/>}
      {free && choices && !pick && <p>Теперь выбери подходящую реплику.</p>}
      {choices && question.options.map((a,i)=><button type="button" class="path-answer path-option" aria-keyshortcuts={String(i+1)} key={a} disabled={!!pick}
        data-grade={pick && (a===question.answer?'ok':a===pick?'bad':'')} onClick={()=>choose(a)}>
        <kbd aria-hidden="true">{i+1}</kbd><span lang={kind==='talk'||kind==='read'||listen?'en':undefined}>{a}</span>{pick && a===question.answer?' ✓':pick===a?' ×':''}</button>)}
      {feedback && <div role="status" class="path-stack">
        {listen && audio.before && <p>На слух — {audio.before===question.answer?'верно':'ошибка'}. Твой выбор — <span lang="en">{audio.before}</span>.</p>}
        <p><b>{listen?'С текстом. ':free?'Выбор реплики. ':''}{pick===question.answer?'Верно. ':'Подходящий ответ — '+question.answer+' '}</b>{question.hint||'Найди в тексте слова, которые это подтверждают.'}</p>
        {last && doc.targets?.map(t=>{
          const status=progress.value.get('words:'+t.id)?.status;
          const added=status && status!=='new';
          return <button type="button" class="path-answer" key={t.id} disabled={added}
            onClick={()=>setStatus('words',t.id,'learning')}>{added?'В твоём словаре':'Добавить в повторение'} · {t.word}</button>;
        })}
        {last && doc.end && <p lang="en">{pick===question.answer?doc.end:'Could you clarify what you mean?'}</p>}
        {doc.target && <>
          <div class="row">{[0,1].map(i=><span key={i}>{doc.pair[i]} · {doc.target.labels[i]} <AudioButton kind="sentence" text={doc.pair[5+i]||doc.pair[i]}/></span>)}</div>
          <Recorder target={doc.target} prompt={'Произнеси только слово «'+doc.pair[doc.target.index]+'» как в образце. Сравни запись с оригиналом.'}/>
        </>}
      </div>}
      {(feedback || (transfer && reply.mode)) && <Button disabled={!ready} onClick={advance} aria-keyshortcuts="Enter">
        <span>{!last?'Дальше':transfer?'Сохранить самооценку':listen||sound||free?'Завершить':'Завершить · '+ok+' из '+doc.questions.length}</span>
        <kbd class="kbd" aria-hidden="true">Enter</kbd>
      </Button>}
      <Report target={[kind,doc.title,question.q,feedback && question.answer].filter(Boolean).join(' · ')} />
    </div>
  </section>;
}

/**
 * «Разбор ошибок» checks the route; topics with mistakes on «Моя практика» need the short drills, which clear them,
 * so the two take turns.
 */
function checksRoute(){
  const {route,path}=theory.peek();
  const trouble=Object.entries(path?.errors??{}).some(([k,n])=>n>0 && drills[k]);
  return Boolean(route?.level) && !(trouble && (path.counts?.fix||0)%2===0);
}

/** «Разбор ошибок» from the grammar route; the short drills stay for everyone else and when the file does not load. */
function RouteBlock(props){
  const {data,error}=useAsync(()=>import('./RouteChecks.jsx'),[]);
  const plain=<Practice {...props}/>;
  if(error)return plain;
  if(!data)return <p role="status">Подбираем задания…</p>;
  return <data.RouteChecks finish={props.finish} fallback={plain}/>;
}

// The daily word queue owns the draft. Attach only this activity's serializable
// state and never recreate a discarded lesson or overwrite a newer session.
export function Activities({tasks,quiet=false,onDone,topic,picked,resumeId}){
  const [state,setState]=useState(()=>{
    const draft=lessonDraft.peek();
    const saved=resumeId && draft?.id===resumeId && draft.pathActivity;
    if(saved && saved.tasks.join()===tasks.join())return saved;
    return {tasks,idx:0,silent:quiet,block:{},result:''};
  });
  const {idx,block,result}=state;
  const silent=quiet||state.silent;
  const kind=tasks[idx];
  useLayoutEffect(()=>{
    const draft=lessonDraft.peek();
    if(resumeId && draft?.id===resumeId && draft.pathActivity!==state)saveLesson({...draft,pathActivity:state});
  },[state,resumeId]);
  const move=(message='',mute=silent)=>{
    stop();
    let next=idx+1;
    while(mute && tasks[next]==='sound')next++;
    if(!message && next>=tasks.length){onDone();return;}
    setState({tasks,idx:next,silent:mute,block:{},result:message});
  };
  const patch=change=>setState(prev=>({...prev,block:{...prev.block,...change}}));
  useEffect(()=>{if(silent && kind==='sound')move();},[silent,kind]);
  // Chosen once per task: the counters change when the block ends.
  const Block=useMemo(()=>kind==='fix' && !topic && !block.doc && checksRoute()?RouteBlock:Practice,[idx]);
  if(!kind)return <Card class="path-stack"><h2>Практика завершена</h2><p>{result}</p><Button onClick={onDone}>Продолжить</Button></Card>;
  if(silent && kind==='sound')return null;
  return <Card class="path-stack">
    <div class="row"><b>{names[kind]} · {duration[kind]} мин</b>
      {!silent && <button class="path-link" onClick={()=>{
        stop();
        if(kind==='sound')move('',true);
        else setState({...state,silent:true});
      }}>Без звука</button>}
      <button class="path-link" onClick={onDone}>Закончить</button>
    </div>
    {result && <p role="status">{result}</p>}
    <Block topic={topic} picked={picked} key={idx} kind={kind} quiet={silent} finish={move} block={block} patch={patch}/>
    <button class="path-link" onClick={()=>move()}>Пропустить задание</button>
  </Card>;
}
