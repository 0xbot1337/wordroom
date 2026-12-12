import { useState, useEffect } from 'preact/hooks';
import { Button, Card, GlossText, AudioButton } from '../../components/index.js';
import { settings, theory, progress, reviews, updateTheory } from '../../lib/store.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { dayKey } from '../../lib/date.js';
import { getSearch } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { setStatus } from '../../lib/study.js';
import { stop } from '../../lib/speech.js';
import { persistTime } from '../../study/persist.js';
import { story, scenes } from './reading.js';
import { conversation, scripts } from './dialogues.js';
import { schedule, drills, names, duration } from './plan.js';
import { contrasts } from './voice.js';
import Recorder from '../speaking/Recorder.jsx';
import Report from '../../components/Report.jsx';
import './path.css';

function lesson(kind,data,level,topic,picked){
  const n=data.counts?.[kind]||0;
  if(kind==='talk')return conversation(data.goal||'life',n,level,picked,data.seenTalk);
  if(kind==='fix'){
    const topics=Object.keys(drills);
    const category=topics.includes(topic)?topic:Object.keys(data.errors||{}).filter(k=>drills[k] && data.errors[k]>0).sort((a,b)=>data.errors[b]-data.errors[a])[0] || topics[n%topics.length];
    const [title,hint,...rows]=drills[category];
    return {title,category,questions:rows.map(([q,...options],i)=>{
      const offset=(n+i+1)%options.length;
      return {q,answer:options[0],hint,options:options.slice(offset).concat(options.slice(0,offset))};
    })};
  }
  if(kind==='sound'){
    const pair=contrasts[n%contrasts.length];
    const index=(n+Math.floor(n/contrasts.length))%2;
    const stress=!!pair[5];
    const labels=pair.slice(2,4);
    return {title:stress?'Ударение в слове':'Похожие звуки',target:{index,labels,stress},pair,
      questions:[{q:stress?'На какой слог падает ударение в выделенном слове?':'Какой звук в начале слова?',line:pair[5+index]||pair[index],answer:labels[index],options:labels,hint:pair[4]}]};
  }
}

function Practice({kind,finish,quiet,topic,picked}){
  const [base]=useState(()=>{
    const data=theory.peek().path||{};
    const config=settings.peek();
    const level=schedule(data,config).level;
    return {data,level,started:Date.now(),content:lesson(kind,data,level,topic,picked)};
  });
  const reader=useAsync(async()=>{
    if(kind!=='read')return null;
    const index=await getSearch().catch(()=>null);
    const {data,level}=base;
    return story({index,level,picked,items:progress.peek(),goal:data.goal,turn:data.counts?.read||0,
      seen:data.seen||[],recent:reviews.peek().slice(-30).map(x=>x.k),
      scores:(data.history||[]).filter(x=>x.kind==='read').map(x=>x.score*2)});
  },[]);
  const doc=base.content||reader.data;
  const [answers,setAnswers]=useState([]);
  const [step,setStep]=useState(0);
  useEffect(()=>()=>stop(),[]);
  const question=doc?.questions[step],pick=answers[step];
  const last=step===doc?.questions.length-1;
  const choose=a=>{ if(!pick && a) setAnswers(prev=>prev.length===step?[...prev,a]:prev); };
  useHotkeys({
    ...Object.fromEntries((question?.options||[]).map((a,i)=>[i+1,()=>choose(a)])),
    Enter:()=>{if(!pick)return false;advance();},
  },{enabled:!!question});
  if(!doc)return <p role="status">{reader.error?'Не удалось подобрать текст. Выбери другое задание.':'Подбираем текст…'}</p>;
  const ok=answers.filter((a,i)=>a===doc.questions[i].answer).length;
  const line=question.fallback && answers[0]!==doc.questions[0].answer?question.fallback:question.line;
  const advance=()=>{
    stop();
    if(!last){setStep(step+1);return;}
    const score=ok/doc.questions.length;
    updateTheory(t=>{
      const p=t.path||{};
      const errors={...p.errors};
      if(doc.category)errors[doc.category]=score===1?Math.max(0,(errors[doc.category]||0)-2):Math.min(10,(errors[doc.category]||0)+1);
      return {path:{...p,start:p.start||dayKey(),errors,
        seen:kind==='read'?[...(p.seen||[]).filter(t=>t!==doc.title),doc.title].slice(-scenes.length):p.seen||[],
        seenTalk:kind==='talk'?[...(p.seenTalk||[]).filter(t=>t!==doc.title),doc.title].slice(-scripts.length):p.seenTalk||[],
        counts:{...p.counts,[kind]:(p.counts?.[kind]||0)+1},
        history:[...(p.history||[]),{date:dayKey(),kind,score}].slice(-100)}};
    });
    persistTime(Math.min(Date.now()-base.started,duration[kind]*60000));
    finish(ok,doc.questions.length);
  };
  return <section class="path-stack">
    <h2>{doc.title}</h2>
    {doc.text && <>
      <div class="row"><strong>{doc.band}</strong><span class="muted">Из твоего словаря · {doc.familiar.length}</span>
      {!quiet && <AudioButton kind="sentence" text={doc.text}/>}</div>
      <GlossText class="path-story" as="p" text={doc.text} lang="en" focusable/>
      {!!doc.targets.length && <div class="row">Обрати внимание {doc.targets.map(t=><a key={t.id} target="_blank" rel="noopener" class="path-chip" href={'#/word/'+encodeURIComponent(t.id)}>{t.word} ↗</a>)}</div>}
    </>}
    {step>0 && kind==='talk' && <p class="path-reply" lang="en">{answers[step-1]}</p>}
    {line && <div class="path-line"><GlossText text={line} lang="en" focusable/>{!quiet && <AudioButton kind="sentence" text={line}/>}</div>}
    <div key={step} class="path-stack">
      <span class="muted">Шаг {step+1} из {doc.questions.length}</span>
      <strong>{question.q}</strong>
      {question.options.map((a,i)=><button type="button" class="path-answer path-option" aria-keyshortcuts={String(i+1)} key={a} disabled={!!pick}
        data-grade={pick && (a===question.answer?'ok':a===pick?'bad':'')} onClick={()=>choose(a)}>
        <kbd aria-hidden="true">{i+1}</kbd><span lang={kind==='talk'||kind==='read'?'en':undefined}>{a}</span>{pick && a===question.answer?' ✓':pick===a?' ×':''}</button>)}
      {pick && <div role="status" class="path-stack">
        <p><b>{pick===question.answer?'Верно. ':'Подходящий ответ — '+question.answer+' '}</b>{question.hint||'Найди в тексте слова, которые это подтверждают.'}</p>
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
        <Button onClick={advance} aria-keyshortcuts="Enter"><span>{last?'Завершить · '+ok+' из '+doc.questions.length:'Дальше'}</span> <kbd class="kbd" aria-hidden="true">Enter</kbd></Button>
      </div>}
      <Report target={kind+' · '+doc.title+' · '+question.q+' · '+question.answer} />
    </div>
  </section>;
}

export function Activities({tasks,quiet=false,onDone,topic,picked}){
  const [idx,setIdx]=useState(0);
  const [silent,setSilent]=useState(quiet);
  const [result,setResult]=useState('');
  const kind=tasks[idx];
  if(!kind)return <Card class="path-stack"><h2>Практика завершена</h2><p>{result}</p><Button onClick={onDone}>Продолжить</Button></Card>;
  return <Card class="path-stack">
    <div class="row"><b>{names[kind]} · {duration[kind]} мин</b>
      {!silent && <button class="path-link" onClick={()=>{stop();setSilent(true);if(kind==='sound'){if(idx+1===tasks.length)onDone();else setIdx(idx+1);}}}>Без звука</button>}
      <button class="path-link" onClick={onDone}>Закончить</button>
    </div>
    {result && <p role="status">{result}</p>}
    <Practice topic={topic} picked={picked} key={kind} kind={kind} quiet={silent} finish={(ok,total)=>{
      setResult(names[kind]+' · верно '+ok+' из '+total);
      let next=idx+1;
      if(silent && tasks[next]==='sound')next++;
      setIdx(next);
    }}/>
    <button class="path-link" onClick={()=>{let next=idx+1;if(silent && tasks[next]==='sound')next++;if(next>=tasks.length)onDone();else setIdx(next);}}>Пропустить задание</button>
  </Card>;
}
