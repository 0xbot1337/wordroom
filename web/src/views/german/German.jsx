import {DURATIONS} from '../../lib/daily-plan.js';
import {CustomMinutes} from '../../components/CustomMinutes.jsx';
import {useEffect,useState,useMemo} from 'preact/hooks';
import {settings,updateSettings,german} from '../../lib/store.js';
import {navigate} from '../../lib/router.js';
import {isDue} from '../../lib/srs.js';
import {label,levels,loadWords,norm} from './lex.js';
import {Session,Entry,hasSavedGermanSession} from './Session.jsx';
import {Texts} from './Texts.jsx';
import './german.css';

function Dictionary({words,phrases=false}){
 const [query,search]=useState(''),[only,toggle]=useState(false),[size,limit]=useState(15);
 const map=german.value;
 const results=useMemo(()=>{
  const q=norm(query);
  const hits=words.filter(w=>(!only||map.get(w.id)?.saved)&&(!q||norm([label(w),w.ru,w.en,w.pl].join(' ')).includes(q)));
  if(!q)return hits;
  function score(w){
   const parts=[w.w,label(w),w.pl||'',...w.ru.split(/[,;]/),...w.en.split(/[,;]/)].map(norm);
   return parts.includes(q)?0:parts.some(t=>t.startsWith(q))?1:2;
  }
  return hits.sort((a,b)=>score(a)-score(b));
 },[map,only,query,words]);
 return <section><div class="de-row">
 <input type="search" aria-label="Поиск" placeholder="Haus, дом, house" value={query} onInput={e=>{search(e.target.value);limit(15)}}/>
 <button aria-pressed={only} onClick={()=>toggle(!only)}>★ Избранное</button></div>
 <p>Найдено · {results.length}</p>
 {results.slice(0,size).map(w=><Entry key={w.id} w={w}/>)}
 {results.length>size&&<button onClick={()=>limit(size+15)}>Показать ещё</button>}</section>
}
import {germanSections,germanPath} from '../../lib/courses.js';
import {News} from '../guide/News.jsx';
const modes={translate:'DE → RU',reverse:'RU → DE',spell:'Письмо',listen:'На слух',article:'der · die · das',plural:'Множественное число',context:'Слово в контексте',phrases:'Выражения'};
export default function German({route,query={}}){
 const tab=route.path.split('/')[2]||(query.tab==='dictionary'?'dictionary':'home');
 return <Course key={tab} tab={tab}/>;
}
function Course({tab}){
 const [mode,start]=useState(null),[words,load]=useState(null),[error,fail]=useState(false);
 const s=settings.value,level=levels.includes(s.deLevel)?s.deLevel:'A1';
 useEffect(()=>{
  if(settings.peek().course!=='de')updateSettings({course:'de'});
  loadWords().then(load).catch(()=>fail(true));
  return ()=>window.speechSynthesis?.cancel();
 },[]);
 const records=[...german.value.values()],seen=records.filter(x=>x.card).length;
 const tries=records.reduce((n,x)=>n+(x.tries||0),0),right=records.reduce((n,x)=>n+(x.right||0),0);
 const due=records.filter(x=>isDue(x)).length;
 const levelWords=useMemo(()=>words?.filter(w=>w.level===level)||[],[words,level]);
 const phrases=useMemo(()=>levelWords.filter(w=>w.p==='phrase'||w.w.includes(' ')),[levelWords]);
 const home=tab==='home',daily=tab==='learn'||home;
 const finish=()=>{window.speechSynthesis?.cancel();start(null)};
 const stats=<section><h2>Мой немецкий</h2><div class="de-metrics">
 {[[seen,'В работе'],[due,'Повторить'],[right+' / '+tries,'Верных ответов'],[Object.keys(s.deLessons||{}).length,'Материалов пройдено']].map(([n,t])=><div key={t}><strong>{n}</strong><small>{t}</small></div>)}</div></section>;
 const title=germanSections.find(([k])=>k===tab)?.[1];
 return <div class="page de-school">
 <header class="page-head"><div class="page-head__text"><p class="page-head__lead">Deutsch · {level}</p><h1>{title}</h1></div>
 {!mode&&<label class="de-row"><input type="checkbox" checked={!!s.trilingual} onChange={e=>updateSettings({trilingual:e.target.checked})}/>Три языка</label>}</header>

 {error?<section>Не удалось открыть словарь. <button onClick={()=>location.reload()}>Повторить</button></section>:!words?<p role="status">Открываем немецкий словарь…</p>:
 mode?<><button onClick={finish}>← Закончить</button><Session words={words} mode={mode} finish={finish}/></>:
 tab==='dictionary'?<Dictionary words={words}/>:tab==='test'?<section><h2>Словарный тест</h2><p>30 вопросов от A1 до C2. Результат поможет выбрать уровень немецкой лексики и не изменит твои повторения.</p><button class="de-main" onClick={()=>start('test')}>Начать тест</button></section>:
 <>
 <div class="de-row"><b>Уровень</b>{levels.map(l=><button key={l} aria-pressed={level===l} onClick={()=>{window.speechSynthesis?.cancel();updateSettings({deLevel:l})}}>{l}</button>)}</div>
 {daily&&<section class="de-hero"><h2>{seen?'Weiter geht’s!':'Guten Tag!'}</h2>
 {!s.deLevel&&<p>Выбери уровень выше или <a href="#/de/test">пройди тест</a>.</p>}
 <button class="de-main" onClick={()=>start('daily')}>{hasSavedGermanSession()?'Продолжить занятие':'Начать занятие'} →</button>
 <p>План · {s.deCount?s.deCount+' слов':(s.deMinutes||5)+' мин'} · к повторению — {due}. Сначала повторим знакомые слова, затем добавим новые.</p>
 <div class="de-row">{DURATIONS.map(m=><button key={m} aria-pressed={!s.deCount&&m===(s.deMinutes||5)} onClick={()=>updateSettings({deMinutes:m,deCount:0})}>{m} мин</button>)}</div>
 <CustomMinutes choices={DURATIONS} active={!s.deCount} value={s.deMinutes||5} onChange={deMinutes=>updateSettings({deMinutes,deCount:0})}/>
 <div class="de-row"><small>Или по числу слов</small>{[10,20,30,50].map(n=><button key={n} aria-pressed={s.deCount===n} onClick={()=>updateSettings({deCount:n})}>{n}</button>)}</div>
 </section>}
 {home&&seen>0&&<News/>}
 {home&&<div class="de-grid">{[['read','Чтение'],['dialog','Диалоги'],['listen','Аудирование'],['grammar','Грамматика']].map(([k,t])=><a class="panel" key={k} href={'#'+germanPath(k)}><strong>{t}</strong><span>Открыть →</span></a>)}</div>}
 {(home||tab==='stats')&&stats}
 {tab==='stats'&&<section><h2>Словарь · {level}</h2><p>В работе {levelWords.filter(w=>german.value.get(w.id)?.card).length} из {levelWords.length}</p>
 <p>В избранном · {levelWords.filter(w=>german.value.get(w.id)?.saved).length}</p><a href="#/de/learn">К занятию</a></section>}
 {['practice','grammar','phrases','listen'].includes(tab)&&<div class="de-row">{Object.entries(modes).filter(([k])=>tab==='practice'||(tab==='grammar'?['article','plural'].includes(k):k===tab)).map(([k,t])=><button key={k} onClick={()=>start(k)}>{t}</button>)}</div>}
 {tab==='phrases'&&<Dictionary key={level} words={phrases} phrases/>}
 {['read','dialog','grammar','listen'].includes(tab)&&<Texts key={tab+level} words={words} level={level} tab={tab}/>}
 </>}
 <footer>Уровни слов ориентировочные. Для многозначных слов сверяй перевод с контекстом. <a href="./licenses/GERMAN.md">Источники</a></footer>
 </div>
}
