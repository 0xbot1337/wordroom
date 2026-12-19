import {readFile} from '../reading/import.js';
import '../reading/book.css';
import {useState,useMemo,useEffect,useRef} from 'preact/hooks';
import {german,settings,updateGerman,updateSettings} from '../../lib/store.js';
import {label,levels,shuffle} from './lex.js';
import {Entry,speak} from './Session.jsx';
import {analyse} from './morphology.js';
import {localGermanVoice,readingPages,resumeReading,saveReading,speakLocally} from './personalReading.js';
import {FolderButton} from '../../community/FolderButton.jsx';
import {materialBank} from './materials.js';
import {rules} from './rules.js';

export const units=[
 ['Am Bahnhof','Mia ist am Bahnhof. Sie hat ein Buch. Der Zug kommt um acht. Mia liest bis acht Uhr.','Wo liest Mia?','Im Zug|Am Bahnhof|In der Schule',1,'Mia wartet am Bahnhof auf den Zug.','Мия ждёт поезд на вокзале.','Mia is waiting for the train at the station.',
 'Mia hat ___ Buch.','ein|eine|einen',0,'Buch ist neutral. Im Akkusativ bleibt ein unverändert.','Buch среднего рода. В винительном падеже ein не меняется.','Buch is neuter. The article ein stays the same in the accusative.'],
 ['Der Einkauf','Paul möchte heute Brot kaufen. Die Bäckerei ist schon geschlossen. Deshalb fährt er zum Supermarkt, obwohl der Weg länger ist.','Warum fährt Paul zum Supermarkt?','Das Brot ist billiger.|Die Bäckerei ist zu.|Er arbeitet dort.',1,'Die Bäckerei ist schon geschlossen.','Пекарня уже закрыта.','The bakery is already closed.',
 'Deshalb ___ er zum Supermarkt.','fahren|er fährt|fährt',2,'Deshalb steht an erster Stelle. Das Verb folgt direkt danach.','После deshalb в начале главного предложения сразу идёт спрягаемый глагол.','The finite verb follows deshalb in second position.'],
 ['Ein freier Platz','Als Lea in den Bus stieg, war nur ein Platz frei. Sie blieb stehen, weil an der nächsten Haltestelle oft ältere Leute einstiegen. Diesmal stieg niemand ein.','Warum blieb Lea stehen?','Sie wollte den Platz freihalten.|Sie musste aussteigen.|Sie hatte Angst.',0,'Sie dachte an die älteren Fahrgäste.','Она подумала о пожилых пассажирах.','She thought of the older passengers.',
 'Lea blieb stehen, weil sie den Platz ___.','wollte freihalten|freihalten wollte|will freihalten',1,'Nach weil steht das Modalverb am Ende.','В придаточном с weil модальный глагол ставим в конец после инфинитива.','In a weil clause the modal verb comes last, after the infinitive.'],
 ['Das Experiment','Die Stadt sperrte eine Straße probeweise für Autos. Zunächst befürchteten die Händler Umsatzeinbußen. Nach drei Monaten meldeten sie mehr Laufkundschaft, aber kaum höhere Einnahmen.','Was zeigen die Ergebnisse?','Die Einnahmen sanken stark.|Es kamen weniger Leute.|Mehr Besucher bedeuten nicht unbedingt mehr Umsatz.',2,'Die Einnahmen stiegen kaum.','Выручка почти не выросла.','Revenue barely rose.',
 'Die Straße ___ für Autos gesperrt.','wurde|hat|würden',0,'Im Vorgangspassiv steht werden mit dem Partizip II.','Пассив действия в прошедшем времени образуется с wurde и причастием II.','The past passive uses wurde and the past participle.'],
 ['Der Umweg','Seit der Verlag auf digitale Korrekturen setzt, gelangen Änderungen schneller in den Satz. Ausgerechnet die eingesparte Zeit fehlt der Redaktion nun, um mit etwas Abstand Widersprüche zu entdecken.','Was kritisiert der Text?','Den Preis der Software|Den Verlust einer Denkpause|Die Zahl der Änderungen',1,'Die frühere Wartezeit hatte einen Nutzen.','Пауза позволяла посмотреть на текст свежим взглядом.','The delay allowed a fresh look at the text.',
 'Die Redaktion sagt, die Pause ___ wichtig.','sei|seien|wären',0,'Der Konjunktiv I kennzeichnet hier indirekte Rede im Singular.','Косвенная речь требует здесь формы Konjunktiv I для единственного числа.','The singular subjunctive I signals reported speech here.'],
 ['Die Lücke','Das Archiv galt als lückenlos, solange niemand nach den Stimmen derer fragte, die nie Gelegenheit hatten, etwas zu hinterlassen. Sein Schweigen als Beleg für Einvernehmen zu deuten, hieße, die Bedingungen seiner Entstehung zu verkennen.','Was wird infrage gestellt?','Der Schluss vom Schweigen auf Zustimmung|Die Echtheit der Briefe|Die zeitliche Ordnung',0,'Fehlende Zeugnisse lassen keine Zustimmung erkennen.','Отсутствие свидетельств не доказывает согласия.','Missing testimony does not imply consent.',
 'Das Schweigen zu deuten, ___ die Umstände zu verkennen.','hießen|hießest|hieße',2,'Die Infinitivgruppe ist ein Subjekt im Singular. Hieße drückt eine hypothetische Folge aus.','Инфинитивная группа выступает подлежащим в единственном числе. Hieße выражает гипотетическое следствие.','The infinitive clause acts as a singular subject. Hieße marks a hypothetical consequence.']
];
function LocalPlayback({text}) {
 const [voice,setVoice]=useState(localGermanVoice);
 const [failed,fail]=useState(false);
 useEffect(()=>{
  const synth=window.speechSynthesis;
  const refresh=()=>setVoice(localGermanVoice());
  refresh();
  synth?.addEventListener?.('voiceschanged',refresh);
  return ()=>synth?.removeEventListener?.('voiceschanged',refresh);
 },[]);
 return <>
 <p role="status">{voice?'Только локальный голос — '+voice.name+'.':'Локальный немецкий голос недоступен. Установи его на устройстве или читай без озвучки.'}</p>
 <div class="de-row">
 <button disabled={!voice} onClick={()=>{
  fail(false);
  speakLocally(text,()=>{setVoice(localGermanVoice());fail(true)});
 }}>Послушать страницу</button>
 <button onClick={()=>window.speechSynthesis?.cancel()}>Стоп</button>
 </div>
 {failed&&<p role="alert">Не удалось озвучить страницу. Проверь локальный немецкий голос.</p>}
 </>;
}

// Entry's standard audio control may use a network voice. In a private
// document show only the dictionary data and save the dictionary ID.
function PrivateEntry({w}) {
 const saved=german.value.get(w.id)?.saved;
 return <div class="de-entry">
 <div class="de-row"><strong lang="de">{label(w)}</strong>
 <button aria-pressed={!!saved} onClick={()=>updateGerman(w.id,{saved:!saved})}>{saved?'В избранном':'Сохранить слово'}</button>
 <FolderButton itemKey={'de:'+w.id} name={label(w)}/></div>
 <small>{w.level} {w.ipa} {w.pl&&' · Pl. die '+w.pl}</small>
 <p lang="de">{w.de}</p>
 {settings.value.trilingual&&<p lang="en">{w.en}</p>}
 {w.ex&&<blockquote><span lang="de">{w.ex}</span>{w.exRu&&<div>{w.exRu}</div>}
 {settings.value.trilingual&&w.exEn&&<div lang="en">{w.exEn}</div>}</blockquote>}
 </div>;
}

export function Reader({words,text,title,personal=false}) {
 const [selected,show]=useState(null);
 const tokens=useMemo(()=>analyse(text,words,personal?undefined:title),[words,text,title,personal]);
 const token=tokens[selected], note=token?.note;
 return <>
 {personal?<LocalPlayback text={text}/>:window.speechSynthesis&&<button onClick={()=>speak(text)}>Послушать текст</button>}
 <p>Нажми на подчёркнутое слово для разбора.</p>
 <p class="de-text" lang="de">{text.slice(0,tokens[0]?.index)}
 {tokens.map(({text:form,after,note:hint},i)=>[
  hint?<button key={i} aria-pressed={selected===i||!!note?.group?.includes(i)}
   onClick={()=>show(selected===i?null:i)}>{form}</button>:form,after,
 ])}</p>
 {note&&<div aria-live="polite">
 <p><strong lang="de">{token.text}</strong>{note.lemma!==token.text&&<> (<span lang="de">{note.lemma}</span>)</>} — {note.ru}</p>
 {note.entry&&(personal?<PrivateEntry key={note.entry.id} w={note.entry}/>:<Entry key={note.entry.id} w={note.entry}/>)}
 </div>}
 </>;
}

function GermanPage({words,page,n,active}) {
 const ref=useRef(null);
 const [ready,show]=useState(false);
 useEffect(()=>{
   if(typeof IntersectionObserver==='undefined'){show(true);return}
   const io=new IntersectionObserver(([entry])=>show(entry.isIntersecting),{rootMargin:'500px'});
   io.observe(ref.current);
   return ()=>io.disconnect();
 },[]);
 return <section class="book-leaf" data-de-page={n} ref={ref} aria-label={'Страница '+(n+1)}>
   <small>{n+1}</small>
   {ready||active?<Reader words={words} text={page} personal/>:<p class="de-text" lang="de">{page}</p>}
 </section>;
}
export function Personal({words}) {
 const [full,all]=useState(false),[error,fail]=useState('');
 const root=useRef(null);
 function jump(n){
   window.speechSynthesis?.cancel();
   if(full)root.current?.querySelector('[data-de-page="'+n+'"]')?.scrollIntoView({block:'start'});
   change(text,n);
 }
 const [{text,page},set]=useState(resumeReading);
 const [stored,report]=useState(true);
 useEffect(()=>{
  if(!full)return;
  const onScroll=()=>{
   const pageNode=document.elementFromPoint?.(innerWidth/2,innerHeight/2)?.closest('[data-de-page]');
   if(pageNode && root.current?.contains(pageNode)){
     const n=Number(pageNode.dataset.dePage);
     if(n!==page){set({text,page:n});report(saveReading(text,n))}
   }
  };
  document.addEventListener('scroll',onScroll,true);
  return ()=>document.removeEventListener('scroll',onScroll,true);
 },[full,text,page]);
 const pages=useMemo(()=>readingPages(text),[text]);
 const current=Math.min(page,pages.length-1);
 useEffect(()=>()=>window.speechSynthesis?.cancel(),[]);
 function change(value,index) {
  window.speechSynthesis?.cancel();
  set({text:value,page:index});
  report(saveReading(value,index));
 }
 return <details onToggle={e=>{if(!e.currentTarget.open)window.speechSynthesis?.cancel()}}>
 <summary>Читать свой немецкий текст</summary>
 <p>Вставь текст. Он и текущая страница сохраняются в этой вкладке до её закрытия.</p>
 <label>Загрузить TXT, DOCX, Markdown или субтитры
 <input type="file" accept=".txt,.docx,.md,.csv,.srt,.vtt" onChange={async e=>{
   const file=e.currentTarget.files?.[0];if(!file)return;
   try{const content=await readFile(file);if(!content.trim())throw Error();fail('');all(false);change(content,0)}
   catch{fail('Не удалось прочитать файл. Попробуй TXT в кодировке UTF-8.')}
 }}/>
 </label>
 {error&&<p role="alert">{error}</p>}
 <label>Свой текст
 <textarea rows="5" lang="de" spellcheck={false} aria-label="Свой текст" value={text} onInput={e=>change(e.target.value,0)}/>
 </label>
 {!stored&&<p role="status">Не удалось сохранить текст в этой вкладке. После перезагрузки его придётся вставить заново.</p>}
 {text&&<button onClick={()=>change('',0)}>Очистить текст</button>}
 {text.trim()&&<>
 {pages.length>1&&<nav class="de-row" aria-label="Страницы своего текста">
 <button disabled={!current} onClick={()=>jump(current-1)}>Назад</button>
 <span aria-live="polite">Страница {current+1} из {pages.length}</span>
 <button disabled={current===pages.length-1} onClick={()=>jump(current+1)}>Дальше</button>
 </nav>}
 {pages.length>1&&<button aria-pressed={full} onClick={()=>{
   window.speechSynthesis?.cancel();all(!full);
   if(!full)requestAnimationFrame(()=>root.current?.querySelector('[data-de-page="'+current+'"]')?.scrollIntoView({block:'start'}));
 }}>{full?'Листать по странице':'Показать книгу целиком'}</button>}
 {full?<div ref={root} class="reader-book book-scroll">{pages.map((p,n)=><GermanPage key={n} page={p} n={n} active={n===current} words={words}/>)}</div>:
 <Reader key={current+':'+pages[current]} words={words} text={pages[current]} personal/>}
 </>}
 </details>;
}
export const catalog=[...units.flatMap((u,i)=>[false,true].map(grammar=>{
 const [q,choices,ix,de,why,en]=u.slice(grammar?8:2);
 const options=choices.split('|');
 return {level:levels[i],kind:grammar?'grammar':'read',title:grammar?'Практикум · '+u[0]:u[0],text:grammar?'':u[1],q,options,correct:options[ix],de,why,en};
})),...materialBank];
export function Texts({level,tab,words}){
 const listening=tab==='listen';
 const lessons=catalog.filter(t=>t.level===level&&(listening?t.kind!=='grammar':t.kind===tab));
 const [index,select]=useState(0);
 const current=lessons[index];
 const done=settings.value.deLessons||{};
 const key=t=>[level,tab,t.title].join('/');
 return <>
 {tab==='read'&&<section><Personal words={words}/></section>}
 <div class="de-lessons">{lessons.map((t,i)=><button key={i} aria-pressed={i===index} onClick={()=>select(i)}>
 {done[key(t)]?'✓ ':''}{i+1} · {t.title}</button>)}</div>
 <Exercise key={key(current)} lesson={current} listening={listening} words={words} next={()=>select((index+1)%lessons.length)}
  pass={()=>updateSettings(prev=>({deLessons:{...prev.deLessons,[key(current)]:true}}))}/>
 </>
}
function Exercise({lesson,words,listening,next,pass}){
 const {kind,title,text,q,correct,why,de,en}=lesson;
 const [answer,set]=useState(null),[shown,reveal]=useState(false),[rate,speed]=useState(.9),[failed,fail]=useState(false);
 const choices=useMemo(()=>shuffle(lesson.options),[lesson]);
 const ok=answer===correct;
 const dialogue=kind==='dialog';
 const rule=kind==='grammar'&&rules[title];
 const lines=text.split(' / ');
 const play=t=>{if(!speak(t,rate,()=>fail(true)))fail(true)};
 useEffect(()=>()=>window.speechSynthesis?.cancel(),[]);
 const choose=x=>{if(!ok){set(x);if(x===correct)pass()}};
 useEffect(()=>{
  function key(e){
   if(e.target.closest?.('details')||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable=true]')||document.querySelector('[role=dialog]'))return;
   if(/^[123]$/.test(e.key))choose(choices[Number(e.key)-1]);
  }
  window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
 });
 return <section><h2>{title}</h2>
 {rule&&<details class="de-rule"><summary>Правило и пример</summary>
 <p>{rule[0]}</p><p lang="de">{rule[1]}</p></details>}
 {listening&&<><div class="de-row">
 <button class="de-main" onClick={()=>play(lines.join(' '))}>Прослушать</button>
 <button onClick={()=>window.speechSynthesis?.cancel()}>Стоп</button>
 {[.7,.9,1.1].map(n=><button key={n} aria-pressed={n===rate} onClick={()=>speed(n)}>{n}×</button>)}
 <button onClick={()=>reveal(!shown)}>{shown?'Скрыть текст':'Показать текст'}</button>
 </div>{failed&&<p role="status">Не удалось озвучить. Проверь немецкий голос на устройстве или открой текст.</p>}</>}
 {(!listening||shown||ok)&&(dialogue?<><p>Прослушай реплики по очереди и повтори роль B.</p>
 {lines.map((l,i)=><button key={i} lang="de" class="de-opt" onClick={()=>play(l)}><b>{i%2?'B':'A'} · </b>{l}</button>)}
 {failed&&<p>Проверь доступность немецкого голоса на устройстве.</p>}</>:kind==='read'?<Reader words={words} text={text} title={title}/>:<p class="de-text" lang="de">{text}</p>)}
 <h3>{q}</h3>
 {choices.map((x,i)=><button key={i} disabled={ok} class="de-opt" aria-pressed={x===answer} onClick={()=>choose(x)}>{i+1} · {x}</button>)}
 {answer!==null&&<div aria-live="polite"><strong>{ok?'Верно!':'Попробуй ещё раз'}</strong>
 {de&&<p lang="de">{de}</p>}<p>{why}</p>{en&&settings.value.trilingual&&<p lang="en">{en}</p>}</div>}
 <button onClick={next}>Дальше →</button>
 </section>
}
