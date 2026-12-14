import {useEffect,useState,useMemo} from 'preact/hooks';
import {settings,updateSettings,german} from '../../lib/store.js';
import {navigate} from '../../lib/router.js';
import {isDue} from '../../lib/srs.js';
import {label,levels,loadWords,norm} from './lex.js';
import {Session,Entry} from './Session.jsx';
import {Texts} from './Texts.jsx';
import './german.css';

function Dictionary({words}){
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
 return <section><h2>Словарь</h2><div class="de-row">
 <input type="search" aria-label="Поиск" placeholder="Haus, дом, house" value={query} onInput={e=>{search(e.target.value);limit(15)}}/>
 <button aria-pressed={only} onClick={()=>toggle(!only)}>★ Избранное</button></div>
 <p>Найдено · {results.length}</p>
 {results.slice(0,size).map(w=><Entry key={w.id} w={w}/>)}
 {results.length>size&&<button onClick={()=>limit(size+15)}>Показать ещё</button>}</section>
}
const tabs={home:'Занятие',dictionary:'Словарь',read:'Чтение',grammar:'Грамматика',test:'Тест уровня'};
export default function German({query={}}){
 const [tab,go]=useState(query.tab==='dictionary'?'dictionary':'home'),[mode,start]=useState(null),[words,load]=useState(null),[error,fail]=useState(false);
 const s=settings.value,level=levels.includes(s.deLevel)?s.deLevel:'A1';
 useEffect(()=>{
  if(settings.peek().course!=='de')updateSettings({course:'de'});
  loadWords().then(load).catch(()=>fail(true));
  return ()=>window.speechSynthesis?.cancel();
 },[]);
 function open(t){window.speechSynthesis?.cancel();start(null);go(t)}
 const records=[...german.value.values()],seen=records.filter(x=>x.card).length;
 const tries=records.reduce((n,x)=>n+(x.tries||0),0),right=records.reduce((n,x)=>n+(x.right||0),0);
 return <div class="de-school">
 <header class="de-row"><strong>Wordroom · Deutsch</strong>
 <button onClick={()=>{updateSettings({course:'en'});navigate('/')}}>К английскому</button><a href="#/folders?course=de">Подборки</a><a href="#/account">Профиль</a></header>
 <nav class="de-row" aria-label="Немецкий">{Object.entries(tabs).map(([k,t])=><button key={k} aria-pressed={k===tab} onClick={()=>open(k)}>{t}</button>)}</nav>
 <label class="de-row"><input type="checkbox" checked={!!s.trilingual} onChange={e=>updateSettings({trilingual:e.target.checked})}/>Три языка · Deutsch / Русский / English</label>
 {error?<section>Не удалось открыть словарь. <button onClick={()=>location.reload()}>Повторить</button></section>:!words?<p role="status">Открываем немецкий словарь…</p>:
 mode?<><button onClick={()=>open('home')}>← Закончить</button><Session words={words} mode={mode} finish={()=>open('home')}/></>:
 tab==='dictionary'?<Dictionary words={words}/>:tab==='test'?<section><h1>Словарный тест</h1><p>30 вопросов от A1 до C2. Результат поможет выбрать уровень немецкой лексики и не изменит твои повторения.</p><button class="de-main" onClick={()=>start('test')}>Начать тест</button></section>:
 <>
 <div class="de-row"><b>Уровень</b>{levels.map(l=><button key={l} aria-pressed={level===l} onClick={()=>{window.speechSynthesis?.cancel();updateSettings({deLevel:l})}}>{l}</button>)}</div>
 {tab==='grammar'&&<div class="de-row"><button onClick={()=>start('article')}>Артикли</button><button onClick={()=>start('plural')}>Множественное число</button></div>}
 {tab==='home'?<>
 <section class="de-hero"><small>DEUTSCH · {level}</small><h1>{seen?'Weiter geht’s!':'Guten Tag!'}</h1>
 <p>{!s.deLevel?'Выбери уровень выше или пройди тест. ':''}Сначала повторим знакомые слова, затем добавим новые.</p>
 <div class="de-row">{[5,10,15,20].map(m=><button key={m} aria-pressed={m===(s.deMinutes||5)} onClick={()=>updateSettings({deMinutes:m})}>{m} мин</button>)}</div>
 <button class="de-main" onClick={()=>start('daily')}>Начать занятие →</button></section>
 <div class="de-grid"><section><h2>Тренировки</h2><div class="de-row">{Object.entries({article:'der · die · das',plural:'Множественное число',context:'Слово в контексте',translate:'DE → RU',reverse:'RU → DE',spell:'Письмо'}).map(([k,t])=><button key={k} onClick={()=>start(k)}>{t}</button>)}</div></section>
 <section><h2>Мой немецкий</h2><p>В работе · {seen}</p><p>К повторению · {records.filter(x=>isDue(x)).length}</p><p>Верных ответов · {right} из {tries}</p></section></div></>:<Texts key={tab+level} words={words} level={level} grammar={tab==='grammar'}/>}
 </>}
 <footer>Уровни слов ориентировочные, по частотности. У многозначных слов переводы могут отличаться по смыслу. <a href="./licenses/GERMAN.md">Источники</a></footer>
 </div>
}
