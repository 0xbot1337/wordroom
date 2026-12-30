import { useState, useEffect } from 'preact/hooks';
import { ArrowUpRight, ChevronDown, Headphones, Pause, Play, Plus, RotateCcw, Search, SkipBack, SkipForward, SlidersHorizontal } from 'lucide-preact';
import { focus } from '../lib/store.js';
import { Select } from '../components/Select.jsx';
import { dayKey, formatClock } from '../lib/date.js';
import { href, navigate } from '../lib/router.js';
import { HUBS } from '../shell/nav.js';
import { toggleTimer, timer, resetTimer, setDuration, syncIdleDuration } from '../views/focus/timer.js';
import { sessionsOn, DURATIONS } from '../views/focus/focus-logic.js';
import * as music from '../views/focus/music.js';
import { Icon, Numeral } from './Dials.jsx';
import Lesson from './Lesson.jsx';
import practiceCover from './listening.webp';
import dictionary from './dictionary.webp';
import exams from './exams.webp';
import './home.css';

const covers = {
  study: { image: practiceCover, caption: 'Упражнения и уроки' },
  words: { image: dictionary, caption: 'Слова и выражения' },
  exams: { image: exams, caption: 'Подготовка и тесты' },
};
const sections = HUBS.filter(hub => covers[hub.id]);

function SectionCard({ hub }) {
  const { image, caption } = covers[hub.id];
  const Glyph = hub.icon;
  return <a class="sb-panel sb-section" href={href(hub.path)} aria-label={hub.label} data-nav={hub.id}>
    <img class="sb-cover" src={image} alt="" width="1024" height="1536"/>
    <div class="sb-caption">
      <span class="sb-tile"><Glyph size={24} strokeWidth={1.7} aria-hidden="true"/></span>
      <div><h2>{hub.label}</h2><small>{caption}</small></div>
      <span class="sb-icon sb-white"><ArrowUpRight size={21} aria-hidden="true"/></span>
    </div>
  </a>;
}

function Focus({today}){
  useEffect(()=>{syncIdleDuration();},[]);
  const clock=timer.value, track=music.currentTrack(), player=music.player.value;
  const playing=player.playing||player.loading;
  const round=sessionsOn(focus.value.days,today)+1;
  return <section class="sb-panel sb-focus">
    <div class="sb-head"><h2>Режим фокуса</h2><Icon extra="sb-white" icon={RotateCcw} label="Сбросить таймер" onClick={()=>resetTimer()}/></div>
    <div class="sb-count">
      <Select class="sb-time" popupClass="sb-menu" aria-label="Длительность таймера"
        value={clock.total/60} onChange={minutes=>setDuration(Number(minutes))}
        renderValue={()=><><Numeral value={formatClock(clock.remaining)}/><small>Таймер <ChevronDown size={16}/></small></>}>
        {[...new Set([...DURATIONS,clock.total/60])].sort((a,b)=>a-b).map(m=><option key={m} value={m}>{m} мин</option>)}
      </Select>
      <div class="sb-round"><Numeral value={String(round).padStart(2,'0')}/><small>Сессия</small></div>
    </div>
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
function DashboardTools() {
  const [query, setQuery] = useState('');
  function search(event) {
    event.preventDefault();
    navigate('/library?q=' + encodeURIComponent(query.trim()));
  }
  return <div class="sb-tools">
    <a href="#/stats"><SlidersHorizontal size={17} aria-hidden="true"/>График повторений</a>
    <form role="search" onSubmit={search}>
      <input value={query} onInput={e=>setQuery(e.currentTarget.value)}
        placeholder="Найти слово или фразу" aria-label="Найти слово или фразу"/>
      <Icon type="submit" icon={Search} label="Искать"/>
    </form>
    <a href="#/library/mine?add=1"><Plus size={18} aria-hidden="true"/>Добавить слово</a>
  </div>;
}

export default function Dashboard(){
  const [today,setToday]=useState(()=>dayKey());
  useEffect(()=>{const id=setInterval(()=>setToday(dayKey()),30000);return ()=>clearInterval(id);},[]);

  return <div class="sb-page">
    <div class="sb-wrap">
      <h1 class="sb-hidden">Сегодня · Say by Day</h1>
      <Lesson today={today}/>
      <div class="sb-panels">
        {sections.map(hub=><SectionCard key={hub.id} hub={hub}/>)}
        <Focus today={today}/>
      </div>
      <DashboardTools/>
      <footer><span>Say by Day · Тестовая версия</span><a href="#/plan">Подробный план</a><a href="#/path">Мой маршрут</a><a href="#/sources">Источники</a></footer>
    </div>
  </div>;
}
