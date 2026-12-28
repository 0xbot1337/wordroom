import { useState, useEffect, useMemo } from 'preact/hooks';
import { AudioLines, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Headphones, Image, Layers, ListChecks, MessageSquare, Pause, PencilLine, Play, Plus, RotateCcw, Search, SkipBack, SkipForward, SlidersHorizontal, Star, Sun, Volume2 } from 'lucide-preact';
import { settings, focus, progress, getItem } from '../lib/store.js';
import { toggleFavorite } from '../lib/study.js';
import { getColloc, getLevel } from '../lib/data.js';
import { collocRows } from '../study/adapters.js';
import { useAsync } from '../lib/hooks.js';
import { addDays, parseDay, dayKey, formatClock } from '../lib/date.js';
import { navigate } from '../lib/router.js';
import { isDue } from '../lib/srs.js';
import { resolvedTheme } from '../lib/theme.js';
import { toastError } from '../lib/toast.js';
import { play, playingKey, stop } from '../lib/speech.js';
import { LEVELS } from '../lib/labels.js';
import { COUNTS } from '../views/practice/deck.js';
import { withCurrent } from '../views/settings/prefs.js';
import { toggleTimer, timer, resetTimer, setDuration, syncIdleDuration } from '../views/focus/timer.js';
import { sessionsOn, DURATIONS } from '../views/focus/focus-logic.js';
import * as music from '../views/focus/music.js';
import { Icon, Numeral } from './Dials.jsx';
import Lesson from './Lesson.jsx';
import portrait from './listening.webp';
import './home.css';

const modes = [
  ['Карточки','cards',Layers],['Тест','quiz',ListChecks],
  ['Правописание','spelling',PencilLine],['Предложения','sentences',MessageSquare],
];
function sound(id,text){
  if(playingKey.value===id) return stop();
  play({id,text,onError:()=>toastError('Не удалось воспроизвести. Проверь голос в настройках.')});
}
const fallback={id:'c:take-your-time',en:'take your time',ru:'не торопись',ex:'Take your time. I can wait.',exRu:'Не спеши. Я подожду.'};
function Phrase({day}){
  const state=useAsync(async()=>collocRows(await getColloc()).rows.filter(p=>p.en.length<=18&&p.ru?.length<=30&&p.ex?.length<=41&&p.exRu?.length<=43),[]);
  const rows=state.data||[];
  const p=rows[day%rows.length]||fallback;
  const saved=getItem('colloc',p.id)?.fav;
  const active=playingKey.value===p.id;
  return <section class="sb-panel sb-phrase">
    <img class="sb-cover" src={portrait} alt="" fetchpriority="high"/>
    <button class="sb-audio" onClick={()=>sound(p.id,p.en)} aria-label={active?'Остановить озвучку':'Прослушать фразу'}>
      <span class="sb-wave"><AudioLines/></span><span>Фраза дня<small>{active?'Слушаем…':'Прослушать'}</small></span>
      <span class="sb-icon sb-white">{active?<Pause/>:<Play fill="currentColor"/>}</span>
    </button>
    <div class="sb-example"><div><h2 lang="en">{p.en}</h2>
      <Icon icon={Star} label={saved?'Убрать из избранного':'В избранное'} aria-pressed={!!saved} onClick={()=>toggleFavorite('colloc',p.id)}/></div>
      <p>{p.ru}</p><hr/><p lang="en">{p.ex}</p><p>{p.exRu}</p>
    </div>
  </section>;
}
function Practice({day}){
  const [mode,set]=useState(0);
  const [override,pick]=useState(null);
  const level=override||settings.value.level||'A1';
  const [size,setSize]=useState(10);
  const state=useAsync(async()=> (await getLevel(level)).words.filter(w=>w.en?.length>=3&&w.en.length<10),[level]);
  const pool=state.data||[];
  const word=pool[day%pool.length];
  const [name,type,Glyph]=modes[mode];
  return <section class="sb-panel sb-practice">
    <div class="sb-head"><h2>Практика</h2><label class="sb-select">{level}<ChevronDown size={17}/><select aria-label="Уровень практики" value={level} onChange={e=>pick(e.currentTarget.value)}>{LEVELS.map(l=><option key={l}>{l}</option>)}</select></label></div>
    <div class="sb-count"><div><Numeral value={mode+1}/><span>из 4<small>Режим практики</small></span></div></div>
    <div class="sb-orbit">
      {modes.map(([caption,key,ic],i)=><Icon key={key} icon={ic} label={caption} aria-pressed={mode===i} onClick={()=>set(i)}/>)}
      {word?<button class="sb-word" aria-label={'Прослушать '+word.en} onClick={()=>sound(word.id,word.en)}><span lang="en">{word.en}</span><Volume2 size={19}/></button>:<button class="sb-word" onClick={state.reload}>{state.error?'Повторить':'…'}</button>}
    </div>
    <label class="sb-mode"><span>{name}<small>{level} · {size} слов</small></span><ChevronDown size={17}/>
      <select aria-label="Слов в быстрой практике" value={size} onChange={e=>setSize(Number(e.currentTarget.value))}>
        {COUNTS.map(n=><option key={n} value={n}>{n} слов</option>)}
      </select>
    </label>
    <div class="sb-tail"><div class="sb-indicators"><Glyph size={18}/>{modes.map((m,i)=><i key={m[1]} class={mode===i?'on':''}/>)}</div>
      <a class="sb-dark" href={'#/practice/'+type+'?c=words&scope='+level+'&n='+size+'&list=all&pool=all&tag=&type=choice&order=shuffle'}>Открыть</a></div>
  </section>;
}
function Focus({today}){
  useEffect(()=>{syncIdleDuration();},[]);
  const clock=timer.value, track=music.currentTrack(), player=music.player.value;
  const playing=player.playing||player.loading;
  const round=sessionsOn(focus.value.days,today)+1;
  return <section class="sb-panel sb-focus">
    <div class="sb-head"><h2>Режим фокуса</h2><Icon extra="sb-white" icon={RotateCcw} label="Сбросить таймер" onClick={()=>resetTimer()}/></div>
    <div class="sb-count"><label class="sb-time"><Numeral value={formatClock(clock.remaining)}/><small>Таймер <ChevronDown size={16}/></small>
      <select aria-label="Длительность таймера" value={clock.total/60} onChange={e=>setDuration(Number(e.currentTarget.value))}>{withCurrent(DURATIONS,clock.total/60).map(m=><option key={m} value={m}>{m} мин</option>)}</select>
    </label><div class="sb-round"><Numeral value={String(round).padStart(2,'0')}/><small>Сессия</small></div></div>
    <div class="sb-clock"><Headphones size={24}/><div><Icon extra="sb-white" icon={clock.running?Pause:Play} label={clock.running?'Пауза таймера':'Запустить таймер'} onClick={toggleTimer}/></div></div>
    <div class="sb-tail"><div class="sb-song"><small>Музыка</small>{track.title}</div>
      <div class="sb-transport">
        <Icon icon={SkipBack} label="Предыдущий трек" onClick={music.prev}/>
        <Icon extra="sb-white" icon={playing?Pause:Play} label={playing?'Пауза музыки':'Включить музыку'} onClick={music.toggle}/>
        <Icon icon={SkipForward} label="Следующий трек" onClick={music.next}/>
      </div></div>
    {player.error&&<small role="alert">{player.error}</small>}
  </section>;
}
const groups=[['Слова',BookOpen,'words','сл.'],['Фразы',MessageSquare,'phrasal','фр.'],['С картинок',Image,'images','карт.']];
const fmt=(key,opts)=>parseDay(key).toLocaleDateString('ru-RU',opts);
function Calendar({today}){
  const [offset,move]=useState(0);
  const [q,search]=useState('');
  const items=progress.value;
  const [days,counts]=useMemo(()=>{
    const days=Array.from({length:7},(_,i)=>addDays(today,offset+i));
    const counts=groups.map(()=>days.map(()=>0));
    const end=parseDay(days[6]);
    for (const item of items.values()){
      if(!isDue(item,end))continue;
      const date=dayKey(new Date(item.card.due)), i=days.indexOf(date<today?today:date);
      if(i>=0)counts[item.c==='images'?2:['colloc','phrasal'].includes(item.c)?1:0][i]++;
    }
    return [days,counts];
  },[offset,today,items]);
  const dt=k=>fmt(k,{day:'numeric',month:'short'});
  const empty=!counts.some(row=>row.some(Boolean));
  return <>
    <div class="sb-tools">
      <a href="#/stats"><SlidersHorizontal size={17}/>График повторений</a>
      <a href="#/library/mine?add=1"><Plus size={18}/>Добавить слово</a>
      <div class="sb-week"><Icon icon={ChevronLeft} label="Предыдущая неделя" disabled={!offset} onClick={()=>move(offset-7)}/><button title="Сегодня" onClick={()=>move(0)}>{dt(days[0])} – {dt(days[6])}</button><Icon icon={ChevronRight} label="Следующая неделя" onClick={()=>move(offset+7)}/></div>
      <form role="search" onSubmit={e=>{e.preventDefault();navigate('/library?q='+encodeURIComponent(q.trim()));}}><input value={q} onInput={e=>search(e.currentTarget.value)} placeholder="Найти слово или фразу" aria-label="Найти слово или фразу"/><Icon type="submit" icon={Search} label="Искать"/></form>
    </div>
    <section class="sb-schedule" aria-label="Ближайшие повторения">
      <div class="sb-days"><span>Подборки</span>{days.map(k=><span key={k} class={k===today?'current':''}>{fmt(k,{weekday:'short'})} {parseDay(k).getDate()}</span>)}</div>
      {groups.map(([name,Glyph,c,suffix],i)=><div class="sb-row" key={c}>
        <a href={['#/library','#/phrasal','#/images'][i]}><Glyph size={18}/>{name}<b>{counts[i].reduce((s,n)=>s+n,0)}</b></a>
        {counts[i].map((n,j)=><span key={j} title={dt(days[j])+', '+name.toLowerCase()+' — '+n}>{n?days[j]===today?<a href="#/review" title="Начать повторение">{n}<em>{suffix}</em></a>:<b>{n}<em>{suffix}</em></b>:<i/>}</span>)}
      </div>)}
      {empty&&<p>{offset?'На эту неделю повторений пока нет.':'После занятия здесь появятся даты повторений.'}</p>}
    </section>
  </>;
}
export default function Dashboard(){
  const [today,setToday]=useState(()=>dayKey());
  useEffect(()=>{const id=setInterval(()=>setToday(dayKey()),30000);return ()=>{clearInterval(id);stop();};},[]);
  const dark=resolvedTheme(settings.value.theme)==='dark';
  const day=Math.floor(Date.parse(today)/86400000);
  return <div class={'sb-page'+(dark?'':' sb-light')}>
    <div class="sb-wrap">
      <h1 class="sb-hidden">Сегодня · Say by Day</h1>
      <div class="sb-panels">
        <Lesson today={today}/><Phrase day={day}/><Practice day={day}/><Focus today={today}/>
      </div>
      <Calendar today={today}/>
      <footer><span>Say by Day · Тестовая версия</span><a href="#/plan">Подробный план</a><a href="#/sources">Источники</a></footer>
    </div>
  </div>;
}
