import { useMemo, useState } from 'preact/hooks';
import { reviews, progress, settings, theory, updateItem } from '../lib/store.js';
import { getLessonsIndex, getLessonFile, getLevel } from '../lib/data.js';
import { useAsync } from '../lib/hooks.js';
import { learningPlan, grammarNeeds, sentenceCheck } from '../lib/training.js';
import { useSessionMode } from '../lib/router.js';
import { Button, Card, GlossText, Translation, ErrorState, Skeleton } from '../components/index.js';
import { resolveItems, adaptWord } from '../study/adapters.js';
import { SessionPlayer } from '../study/SessionPlayer.jsx';
import Recorder from './speaking/Recorder.jsx';
import { SlipTable } from './report/Report.jsx';
import { slipProfile } from '../lib/slips.js';
import { dayKey } from '../lib/date.js';
import { logWork } from '../lib/study.js';

function Sentence({ item, next }) {
  const [text,setText]=useState('');
  const [result,setResult]=useState('');
  const [saved,setSaved]=useState(false);
  const save=()=>{
    updateItem(item.collection,item.id,p=>({notes:{...p.notes,personalExample:text.trim()}}));
    setSaved(true);
    logWork('writing', 1);
  };
  return <div class="coach-stack">
    <h3 lang="en" class="word coach-prompt">{item.en}</h3>
    <Translation text={item.ru} />
    <label htmlFor="coach-line">Составь предложение о себе с этим выражением.</label>
    <textarea id="coach-line" class="input" lang="en" maxLength={400} value={text} placeholder="Write your sentence…" onInput={e=>{setText(e.currentTarget.value);setResult('');setSaved(false);}} />
    <div class="recorder-actions">
      <Button disabled={!text.trim()} onClick={()=>setResult(sentenceCheck(text,item.en))}>Проверить</Button>
      <Button variant="ghost" onClick={next}>Другое слово</Button>
    </div>
    {result && <div class="coach-stack" role="status">
      <p>{result==='matched'?'Выражение найдено. Проверь время глагола и порядок слов.':result==='short'?'Добавь контекст. Например, где и когда это случилось?':'Не удалось найти выражение целиком. Проверь форму слова или сравни свой вариант с примером.'}</p>
      {item.ex && <><GlossText as="p" text={item.ex} lang="en" focusable /><Translation text={item.exRu} /></>}
      <p class="muted">Проверяем наличие выражения. Смысл и грамматику оцени самостоятельно.</p>
      <Button variant="secondary" disabled={saved} onClick={save}>{saved?'Сохранено в словаре':progress.value.get(item.key)?.notes?.personalExample?'Заменить мой пример в словаре':'Сохранить мой пример в словаре'}</Button>
    </div>}
  </div>;
}

function Recommendations({ needs }) {
  const index=useAsync(()=>getLessonsIndex(),[]);
  const list=index.data?.grammar ?? [];
  const top=needs.slice(0,3);
  const exercises=useAsync(async()=>Promise.all(top.map(async n=>{
    const lesson=list.find(x=>x.id===n.id);
    if (!lesson?.practice) return null;
    const doc=await getLessonFile(lesson.practice);
    return doc.parts.flatMap(p=>p.exercises).find(e=>String(e.id)===n.exercise);
  })),[index.data,top.map(x=>x.id+':'+x.exercise).join('|')]);
  return <Card class="coach-stack">
    <h2>Что повторить по грамматике</h2>
    {!top.length && <p>После проверки упражнений здесь появятся темы с ошибками. Начни с <a class="coach-link" href="#/grammar">грамматики</a>.</p>}
    {top.map((n,i)=><div class="coach-stack" key={n.id+n.exercise}>
      <a class="coach-link" href={'#/grammar/'+n.id+'/practice?exercise='+encodeURIComponent(n.exercise)}>
        {list.find(x=>x.id===n.id)?.title ?? 'Урок'} · {exercises.data?.[i]?.title ?? 'Повторить упражнение'} ↗
      </a>
      <span class="muted">Верно {n.ok} из {n.total} · <a href={'#/grammar/'+n.id}>Вернуться к теории</a></span>
    </div>)}
  </Card>;
}

export default function Coach() {
  const [run,setRun]=useState(null);
  const [cursor,setCursor]=useState(0);
  const log=reviews.value, items=progress.value;
  const plan=useMemo(()=>learningPlan(log,items),[log,items]);
  const needs=grammarNeeds(theory.value);
  const level=settings.value.level || 'A1';
  const recent=[...new Set([...plan.mistakes,...plan.recent])].slice(0,10);
  const deck=useAsync(async()=>{
    const personal=[...(await resolveItems(recent)).values()];
    if (personal.length>=5) return personal;
    const fallback=await getLevel(level).catch(error=>{ if (!personal.length) throw error; return null; });
    const words=fallback?.words ?? [];
    const pool=words.filter(w=>w.ex && w.en.length>=4 && /^(noun|verb|adj|adv)$/.test(w.pos) && !recent.includes('words:'+w.id));
    const offset=Math.floor(Math.random()*Math.max(1,pool.length-10));
    return personal.concat(pool.slice(offset,offset+10).map(w=>adaptWord({...w,level})));
  },[level,recent.join('|')]);
  const item=deck.data?.[cursor%deck.data.length];
  useSessionMode(Boolean(run));
  const slips=slipProfile(theory.value.slips, reviews.value, dayKey());
  if (run) return <SessionPlayer mode="practice" title={run.title} exercise={run.type} queue={run.keys} onExit={()=>setRun(null)} homeLabel="К моим ошибкам" />;
  return <div class="page coach-stack">
    <a class="coach-link" href="#/">← Сегодня</a>
    <h1>Мои ошибки</h1>
    <Card class="coach-stack"><h2>Мой маршрут</h2><p>Чтение, диалоги, произношение и разбор ошибок на 12 недель.</p><Button href="#/path">Открыть маршрут</Button></Card>
    <Card class="coach-stack">
      <h2>Работа над ошибками</h2>
      <p>{plan.mistakes.length ? 'Сначала частые ошибки. Слово выйдет из списка после двух уверенных ответов подряд.' : 'Здесь появятся слова, с которыми возникли трудности.'}</p>
      {plan.mistakes.length>0 && <Button onClick={()=>setRun({title:'Работа над ошибками',type:'mix',keys:plan.mistakes.slice(0,10)})}>Повторить · {Math.min(10,plan.mistakes.length)} из {plan.mistakes.length}</Button>}
    </Card>
    <Card class="coach-stack">
      <h2>Что осталось в памяти</h2>
      <p>Берём первый ответ по каждому слову через 7–29, 30–89 и 90+ дней после первого успешного повторения в журнале. Учитываем и обычные занятия.</p>
      <div class="coach-memory">{plan.memory.map(b=><div key={b.days}>
        <h3>Через {b.days} дней</h3>
        <strong>{b.tested ? Math.round(b.ok/b.tested*100)+'%' : 'Пока нет данных'}</strong>
        {b.tested>0 && <span>Вспомнил {b.ok} из {b.tested}</span>}
        {b.due.length>0 && <Button variant="secondary" onClick={()=>setRun({title:'Проверка памяти',type:'spelling',keys:b.due.slice(0,10)})}>Проверить · {Math.min(10,b.due.length)}</Button>}
      </div>)}</div>
    </Card>
    <Card class="coach-stack">
      <h2>Языковые ошибки за 30 дней</h2>
      {slips.length ? <><SlipTable rows={slips}/><Button href="#/weak">Потренировать слабые места · 5 минут</Button></> : <p>Виды ошибок появятся, когда ты напишешь свои предложения: в <a class="coach-link" href="#/writing">«Письме»</a>, <a class="coach-link" href="#/dialogs">диалогах</a> или заданиях на слова.</p>}
    </Card>
    <Recommendations needs={needs}/>
    <Card class="coach-stack">
      <h2>Из слов в речь</h2>
      {deck.loading ? <Skeleton height={120}/> : item ? <Sentence key={item.key} item={item} next={()=>setCursor(i=>i+1)}/> : <ErrorState error={deck.error} onRetry={deck.reload} />}
    </Card>
    <Card><Recorder key={item?.key} prompt={item ? 'Расскажи о недавнем событии. Используй «'+item.en+'» и объясни, почему это важно для тебя.' : 'Расскажи о том, что изменилось за последнюю неделю.'}/></Card>
  </div>;
}
