import { useState, useEffect } from 'preact/hooks';
import { ArrowUpRight, Plus, Search } from 'lucide-preact';
import { dayKey } from '../lib/date.js';
import { href, navigate } from '../lib/router.js';
import { HUBS, SECTION } from '../shell/nav.js';
import { Icon } from './Dials.jsx';
import Lesson from './Lesson.jsx';
import { Notes } from '../views/focus/FocusPanel.jsx';
import practiceCover from './practice.webp';
import placement from './placement.webp';
import dictionary from './dictionary.webp';
import exams from './exams.webp';
import './home.css';

const covers = {
  study: { image: practiceCover, caption: 'Упражнения и уроки' },
  words: { image: dictionary, caption: 'Слова и выражения' },
  exams: { image: exams, caption: 'Подготовка и тесты' },
  placement: { image: placement, caption: 'Словарный запас' },
};
const sections = [...HUBS.filter(hub => covers[hub.id]), { ...SECTION.placement, id: 'placement' }];

function SectionCard({ hub }) {
  const { image, caption } = covers[hub.id];
  return <a class="sb-panel sb-section" href={href(hub.path)} aria-label={hub.label} data-nav={hub.id}>
    <img class="sb-cover" src={image} alt="" width="1024" height="1536"/>
    <div class="sb-caption">
      <div><h2>{hub.label}</h2><small>{caption}</small></div>
      <span class="sb-icon sb-white"><ArrowUpRight size={21} aria-hidden="true"/></span>
    </div>
  </a>;
}

function DashboardTools() {
  const [query, setQuery] = useState('');
  function search(event) {
    event.preventDefault();
    navigate('/library?q=' + encodeURIComponent(query.trim()));
  }
  return <div class="sb-tools">
    <form role="search" onSubmit={search}>
      <input value={query} onInput={e=>setQuery(e.currentTarget.value)}
        placeholder="Найти слово или фразу" aria-label="Найти слово или фразу"/>
      <Icon type="submit" icon={Search} label="Искать"/>
    </form>
    <a class="sb-glass" href="#/library/mine?add=1" title="Добавить слово"><span>Добавить слово</span><Plus aria-hidden="true"/></a>
  </div>;
}

export default function Dashboard(){
  const [today,setToday]=useState(()=>dayKey());
  useEffect(()=>{const id=setInterval(()=>setToday(dayKey()),30000);return ()=>clearInterval(id);},[]);

  return <div class="sb-page">
    <div class="sb-wrap">
      <h1 class="sb-hidden">Сегодня · Say by Day</h1>
      <DashboardTools/>
      <div class="sb-top">
        <Lesson today={today}/>
        <aside class="sb-notes" aria-label="Мои заметки"><Notes variant="dashboard"/></aside>
      </div>
      <div class="sb-panels">
        {sections.map(hub=><SectionCard key={hub.id} hub={hub}/>)}
      </div>
      <footer><span>Say by Day · Тестовая версия</span><a href="#/plan">Подробный план</a><a href="#/path">Мой маршрут</a><a href="#/sources">Источники</a></footer>
    </div>
  </div>;
}
