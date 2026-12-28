import { useEffect, useState } from 'preact/hooks';
import {
  ArrowLeft, BookOpen, ChevronDown, ChevronRight, ChartColumn, GraduationCap,
  Headphones, Library, Moon, Search, Settings, Sun, UserRound,
} from 'lucide-preact';
import { settings, updateSettings } from '../lib/store.js';
import { resolvedTheme } from '../lib/theme.js';
import { focusSheetOpen } from '../lib/ui.js';
import { route, back } from '../lib/router.js';
import { Dialog } from '../components/Dialog.jsx';
import { RAIL_NAV, BOTTOM_NAV, itemActive } from '../shell/nav.js';
import darkLogo from './say-by-day-dark.svg';
import lightLogo from './say-by-day.svg';

const sections = [
  ['Учебные материалы', Library, ['phrasal','collocations','prepositions','images','map','folders']],
  ['Навыки и экзамены', GraduationCap, ['grammar','listening','reading','speaking','exams','placement']],
  ['Личное', UserRound, ['path','coach','favorites','mine','difficult','review','plan','account','plus']],
  ['Помощь', BookOpen, ['guide','sources']],
];
const extra = [
  ['favorites','Избранное','/library/favorites'], ['mine','Мои слова','/library/mine'],
  ['difficult','Трудные слова','/library/difficult'], ['plan','Подробный план','/plan'],
  ['path','Мой маршрут','/path'], ['review','Повторение','/review'],
].map(([name,label,path]) => ({name,label,path,icon:BookOpen}));
const byName = Object.fromEntries([...RAIL_NAV,...BOTTOM_NAV,...extra].map(i => [i.name,i]));
const primary = [byName.today, {...byName.practice,label:'Практика'},byName.library];
const direct = [{ ...byName.stats, label:'Прогресс', icon:ChartColumn }, {...byName.settings,icon:Settings}];

function MenuItems({items, close}) {
  return items.map(({name,label,path,icon:Icon}) =>
    <a key={name} class="sd-link" href={'#'+path} onClick={close}>
      <Icon size={19} aria-hidden="true"/>{label}<ChevronRight size={16} aria-hidden="true"/>
    </a>);
}

function Menu({close}) {
  const [query,search] = useState('');
  const term = query.toLowerCase().trim().replaceAll('ё','е');
  const found = [...primary,...direct,...sections.flatMap(([, , names])=>names.map(n=>byName[n]))]
    .filter(i=>i.label.toLowerCase().replaceAll('ё','е').includes(term));
  return <Dialog open onClose={close} title="Все разделы">
    <label class="sd-find"><Search aria-hidden="true" size={19}/>
      <input type="search" aria-label="Найти раздел" value={query} placeholder="Найти раздел" onInput={e=>search(e.currentTarget.value)}/>
    </label>
    {term ? <div class="sd-found">
      {found.length ? <MenuItems items={found} close={close}/> : <p>Нет такого раздела. Попробуй другое название.</p>}
    </div> : <>
      {sections.map(([title, Icon, names])=>
        <details class="sd-folder" name="sd-sections" key={title}>
          <summary><Icon size={20} aria-hidden="true"/>{title}<ChevronDown size={17} aria-hidden="true"/></summary>
          <MenuItems items={names.map(n=>byName[n])} close={close}/>
        </details>)}
      <div class="sd-direct"><MenuItems items={direct} close={close}/></div>
    </>}
  </Dialog>;
}

export function PreviewHeader() {
  const [open,show] = useState(false);
  const {path} = route.value;
  const dark = resolvedTheme(settings.value.theme)==='dark';
  useEffect(()=>show(false),[path]);
  const top = primary.some(i=>i.path===path);
  return <header class="sd-header sd-shell">
    <a class="sd-logo" href="#/" title="Сегодня"><img alt="Say by Day" width="651" height="136" src={dark?darkLogo:lightLogo}/></a>
    <nav aria-label="Основная навигация">
      {primary.map(i=><a key={i.path} aria-current={itemActive(i,path)?'page':undefined} href={'#'+i.path}>{i.label}</a>)}
      <button aria-expanded={open} aria-haspopup="dialog" onClick={()=>show(true)} class={!primary.some(i=>itemActive(i,path))?'is-current':''}>Ещё <ChevronDown size={15}/></button>
    </nav>
    <div class="sd-utils">
      <button class="sd-icon" title="Музыка, таймер и заметки" aria-label="Фокус, музыка и заметки" onClick={()=>{focusSheetOpen.value=true;}}><Headphones/></button>
      <button class="sd-icon" title={dark?'Светлая тема':'Тёмная тема'} aria-label={dark?'Светлая тема':'Тёмная тема'} onClick={()=>updateSettings({theme:dark?'light':'dark'})}>{dark?<Sun/>:<Moon/>}</button>
      <a class="sd-icon" title="Настройки" aria-label="Настройки" href="#/settings"><Settings/></a>
    </div>
    {!top && <div class="sd-back"><button onClick={()=>back('/')}><ArrowLeft size={17}/>Назад</button></div>}
    {open && <Menu close={()=>show(false)}/>}
  </header>;
}
