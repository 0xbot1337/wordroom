import { useEffect, useMemo, useState } from 'preact/hooks';
import { ArrowUpRight, ChevronDown, Flame, Layers, ListChecks, MessageSquare, Pause, PencilLine, Star, Volume2 } from 'lucide-preact';
import { settings, daily, reviews, getItem } from '../lib/store.js';
import { toggleFavorite } from '../lib/study.js';
import { getColloc } from '../lib/data.js';
import { collocRows } from '../study/adapters.js';
import { useAsync } from '../lib/hooks.js';
import { dayKey } from '../lib/date.js';
import { toastError } from '../lib/toast.js';
import { play, playingKey, stop } from '../lib/speech.js';
import { countLabel, DAY_FORMS } from '../lib/labels.js';
import { reviewsByDay, visibleStreak } from '../views/learn/plan.js';
import { COUNTS } from '../views/practice/deck.js';
import Lesson from './Lesson.jsx';
import portrait from './listening.webp';

const modes = [
  ['Карточки','cards',Layers,'Вспомни перевод'],
  ['Тест','quiz',ListChecks,'Выбери ответ'],
  ['Правописание','spelling',PencilLine,'Напиши слово'],
  ['Предложения','sentences',MessageSquare,'Заполни пропуск'],
];
const fallback = {id:'c:take-your-time',en:'take your time',ru:'не торопись',ex:'Take your time. I can wait.',exRu:'Не спеши. Я подожду.'};

function Phrase({day}) {
  const state=useAsync(async()=>collocRows(await getColloc()).rows.filter(p=>p.en.length<=20&&p.ru?.length<=36&&p.ex?.length<=54&&p.exRu?.length<=62),[]);
  const rows=state.data||[];
  const p=rows[day%rows.length]||fallback;
  const saved=getItem('colloc',p.id)?.fav;
  const active=playingKey.value===p.id;
  function listen() {
    if (active) return stop();
    play({id:p.id,text:p.en,onError:()=>toastError('Не удалось воспроизвести. Проверь голос в настройках.')});
  }
  return <section class="sd-phrase" aria-label="Фраза дня">
    <img src={portrait} alt="" fetchpriority="high"/>
    <div class="sd-caption"><span>Фраза дня</span>
      <button class="sd-icon" aria-label={saved?'Убрать из избранного':'В избранное'} aria-pressed={!!saved}
        onClick={()=>toggleFavorite('colloc',p.id)}><Star fill={saved?'currentColor':'none'}/></button>
    </div>
    <div class="sd-phrase-body">
      <div><h2 lang="en">{p.en}</h2><button class="sd-icon" onClick={listen} aria-label={active?'Остановить озвучку':'Прослушать фразу'}>{active?<Pause/>:<Volume2/>}</button></div>
      <p>{p.ru}</p>
      <details><summary>Пример <ChevronDown size={16}/></summary><p lang="en">{p.ex}</p><p>{p.exRu}</p></details>
    </div>
  </section>;
}

function Practice() {
  const level=settings.value.level || 'A1';
  const [size,setSize]=useState(10);
  return <section class="sd-fast" aria-labelledby="sd-fast-name">
    <div class="sd-fast-top"><h2 id="sd-fast-name">Быстрая практика</h2>
      <label class="sd-choice">{level} · {size} слов<ChevronDown size={15}/>
        <select aria-label="Слов в быстрой практике" value={size} onChange={e=>setSize(Number(e.currentTarget.value))}>
          {COUNTS.map(n=><option key={n} value={n}>{n} слов</option>)}
        </select>
      </label>
    </div>
    <div class="sd-modes">
      {modes.map(([title,mode,Icon,description])=>
        <a key={mode} href={'#/practice/'+mode+'?c=words&scope='+level+'&n='+size+'&list=all&pool=all&tag=&type=choice&order=shuffle'}>
          <span class="sd-glyph"><Icon size={23}/></span>
          <div><h3>{title}</h3><p>{description}</p></div>
          <ArrowUpRight size={18} aria-hidden="true"/>
        </a>)}
    </div>
  </section>;
}

export default function Dashboard() {
  const [today,setToday]=useState(()=>dayKey());
  useEffect(()=>{
    const id=setInterval(()=>setToday(dayKey()),30000);
    return ()=>{clearInterval(id);stop();};
  },[]);
  const log=reviews.value;
  const byDay=useMemo(()=>reviewsByDay(log),[log]);
  const streak=visibleStreak(daily.value,byDay,{today});
  return <div class="sd-dashboard sd-shell">
    <Lesson today={today}/>
    <Phrase day={Math.floor(Date.parse(today)/86400000)}/>
    <Practice/>
    <footer>
      <a href="#/stats">{streak>0 && <><Flame size={17}/>{countLabel(streak,DAY_FORMS)} подряд · </>}Мой прогресс<ArrowUpRight size={15}/></a>
      <span>Say by Day · Тестовая версия</span>
    </footer>
  </div>;
}
