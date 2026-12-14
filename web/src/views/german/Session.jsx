import {useEffect,useState,useRef,useLayoutEffect} from 'preact/hooks';
import {german,updateGerman,settings,updateSettings} from '../../lib/store.js';
import {Rating,applyRating,isDue} from '../../lib/srs.js';
import {FolderButton} from '../../community/FolderButton.jsx';
import {NotesEditor} from '../../study/WordDetails.jsx';
import {label,levels,shuffle,norm} from './lex.js';

export function speak(text){
 if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return false;
 const s=new SpeechSynthesisUtterance(text);
 s.lang='de-DE';s.rate=.88;
 window.speechSynthesis.cancel();window.speechSynthesis.speak(s);
 return true;
}
export function Entry({w}){
 const [notesOpen,setNotes]=useState(false);
 const saved=german.value.get(w.id)?.saved;
 return <div class="de-entry">
 <div class="de-row"><strong lang="de">{label(w)}</strong>
 {window.speechSynthesis&&<button onClick={()=>speak(label(w))}>Слушать</button>}
 <button aria-pressed={!!saved} onClick={()=>updateGerman(w.id,{saved:!saved})}>{saved?'★ В избранном':'☆ Сохранить'}</button>
 <FolderButton itemKey={'de:'+w.id} name={label(w)}/></div>
 <small>{w.level} ≈ {w.ipa} {w.pl&&' · Pl. die '+w.pl}</small>
 <p lang="de">{w.de}</p><p>RU · {w.ru}</p>{settings.value.trilingual&&<p lang="en">EN · {w.en}</p>}
 {w.ex&&<blockquote><span lang="de">{w.ex}</span>{w.exRu&&<div>{w.exRu}</div>}{settings.value.trilingual&&w.exEn&&<div lang="en">{w.exEn}</div>}</blockquote>}
 <details onToggle={e=>setNotes(e.currentTarget.open)}><summary>Мои заметки и подсказки учеников</summary>
 {notesOpen&&<NotesEditor key={w.id} c="de" id={w.id} notes={german.value.get(w.id)?.notes}/>}</details>
 </div>
}
export function plan(words,progress,level,count,mode){
 const pool=words.filter(w=>{
  if(mode==='article')return !!w.art;
  if(mode==='plural')return !!w.pl&&!!w.art;
  if(mode==='context')return !!w.ex&&w.ex.split(/[^a-zäöüß-]+/i).some(token=>norm(token)===norm(w.w));
  return true;
 });
 if(mode==='test')return levels.flatMap(l=>shuffle(pool.filter(w=>w.level===l)).slice(0,5));
 const due=pool.filter(w=>isDue(progress.get(w.id))).sort((a,b)=>progress.get(a.id).card.due.localeCompare(progress.get(b.id).card.due));
 const fresh=pool.filter(w=>w.level===level&&!progress.get(w.id)?.card);
 fresh.sort((a,b)=>Number(!!progress.get(b.id)?.saved)-Number(!!progress.get(a.id)?.saved));
 return [...due,...fresh].slice(0,count);
}
function question(w,words,kind){
 const key=kind==='reverse'?label:x=>x.ru;
 const answer=kind==='plural'?w.pl:kind==='article'?w.art:(kind==='spell'||kind==='context')?w.w:key(w);
 const options=new Set([answer]);
 if(kind==='article')return {answer,choices:['der','die','das']};
 if(['spell','plural','context'].includes(kind))return {answer,choices:[]};
 for(const x of shuffle(words.filter(x=>x.level===w.level))){
  if(x.w!==w.w&&x.ru!==w.ru&&x.p===w.p)options.add(key(x));
  if(options.size===4)break;
 }
 for(const x of words){
  if(options.size===4)break;
  if(x.w!==w.w&&x.ru!==w.ru)options.add(key(x));
 }
 return {answer,choices:shuffle([...options])};
}
export function Session({words,mode,finish,selection}){
 const test=mode==='test';
 const [list]=useState(()=>selection||plan(words,german.peek(),settings.peek().deLevel||'A1',(settings.peek().deMinutes||5)*2,mode));
 const [preview,previewAt]=useState(0);
 const [fresh]=useState(()=>mode==='daily'?list.filter(x=>!german.peek().get(x.id)?.card):[]);
 const [results,set]=useState([]),[picked,pick]=useState(null),[typed,type]=useState(''),[silent,mute]=useState(!window.speechSynthesis);
 const lock=useRef(false);
 const i=results.length,w=preview<fresh.length?null:list[i];
 let kind=mode==='daily'?['translate','reverse','listen','spell'][i%4]:mode;
 if(kind==='listen'&&silent)kind='translate';
 const [q,setQ]=useState(null);
 useEffect(()=>{
  if(!w)return;
  setQ(question(w,words,kind));lock.current=false;
  if(kind==='listen'&&!speak(label(w)))mute(true);
  return ()=>window.speechSynthesis?.cancel();
 },[w,kind]);
 function choose(value){
  if(!q||lock.current)return;
  lock.current=true;
  const ok=norm(value)===norm(q.answer);
  if(!test){
   const prev=german.peek().get(w.id);
   const {patch}=applyRating(prev,ok?Rating.Good:Rating.Again);
   updateGerman(w.id,{...patch,tries:(prev?.tries||0)+1,right:(prev?.right||0)+Number(ok)});
  }
  pick({value,ok});
 }
 function next(){if(picked){set([...results,picked.ok]);pick(null);type('');setQ(null)}}
 useLayoutEffect(()=>{
  function key(e){
   if(!q||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,[contenteditable=true]'))return;
   if(picked&&e.key==='Enter'&&!e.target.closest?.('button')){e.preventDefault();next()}
   else if(/^[1-4]$/.test(e.key)&&q.choices[+e.key-1])choose(q.choices[+e.key-1]);
  }
  window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
 });
 if(preview<fresh.length)return <section>
 <small>Знакомство · {preview+1} / {fresh.length} · без оценки</small>
 <Entry w={fresh[preview]}/>
 <div class="de-row"><button class="de-main" onClick={()=>previewAt(preview+1)}>{preview+1===fresh.length?'Перейти к практике':'Следующее слово'}</button>
 {preview+1<fresh.length&&<button onClick={()=>previewAt(fresh.length)}>Сразу к практике</button>}</div></section>;
 if(!w){
  let index=0;
  while(index<5&&results.slice(index*5,index*5+5).filter(Boolean).length>=4)index++;
  return <section><h2>{i?'Готово · '+results.filter(Boolean).length+' из '+i:'На сегодня всё повторено'}</h2>
  {test&&<p>Ориентир по словарю — {levels[index]}. Начни с этого уровня. Это короткая оценка узнавания слов, без проверки речи и грамматики.</p>}
  {test&&levels.map((l,j)=><p key={l}>{l} · {results.slice(j*5,j*5+5).filter(Boolean).length} из 5</p>)}
  <button class="de-main" onClick={()=>{if(test)updateSettings({deLevel:levels[index]});finish()}}>{test?'Выбрать '+levels[index]:'К занятиям'}</button>
  {!test&&list.filter((x,j)=>!results[j]).map(x=><Entry key={x.id} w={x}/>)}</section>
 }
 if(!q)return null;
 return <section><small>{test?'Словарный тест':'Практика'} · {i+1} / {list.length}</small>
 <progress value={i+1} max={list.length}/>
 <p>{{listen:'Что ты слышишь?',article:'Выбери артикль',reverse:'Как сказать по-немецки?',context:'Вставь пропущенное слово',plural:'Напиши множественное число без артикля',spell:'Введи по-немецки без артикля'}[kind]||'Выбери перевод'}</p>
 {kind==='listen'?<div class="de-row"><button onClick={()=>speak(label(w))}>Прослушать</button>{!picked&&<button onClick={()=>mute(true)}>Без звука до конца</button>}</div>:<h2>{kind==='context'?w.ex.replace(/[a-zäöüß-]+/gi,t=>norm(t)===norm(w.w)?'___':t):kind==='spell'||kind==='reverse'?w.ru:kind==='article'?w.w:label(w)}</h2>}
 {!q.choices.length?<form class="de-row" onSubmit={e=>{e.preventDefault();if(typed.trim())choose(typed)}}><input autoFocus lang="de" aria-label="Ответ" autoComplete="off" disabled={!!picked} value={typed} onInput={e=>type(e.target.value)}/><button disabled={!!picked}>Проверить</button><button type="button" disabled={!!picked} onClick={()=>choose('')}>Не знаю</button></form>:
 q.choices.map((s,j)=><button class="de-opt" key={s} disabled={!!picked} aria-pressed={picked?.value===s} onClick={()=>choose(s)}>{j+1} · {s}</button>)}
 {picked&&<><p aria-live="polite">{picked.ok?'Верно!':'Правильный ответ — '+q.answer}</p><button class="de-main" ref={el=>el?.focus()} onClick={next}>Дальше ↵</button><Entry w={w}/></>}
 </section>
}
