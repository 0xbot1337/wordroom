import {useState,useMemo} from 'preact/hooks';
import {settings} from '../../lib/store.js';
import {norm,levels} from './lex.js';
import {Entry,speak} from './Session.jsx';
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
const forms={ist:'sein',bin:'sein',bist:'sein',sind:'sein',war:'sein',waren:'sein',hat:'haben',habe:'haben',hatte:'haben',liest:'lesen',kommt:'kommen',fährt:'fahren',geht:'gehen',blieb:'bleiben',stieg:'steigen',möchte:'mögen',kann:'können',wollte:'wollen',hieß:'heißen',wurde:'werden',hatten:'haben',galt:'gelten',fragte:'fragen',stiegen:'steigen',isst:'essen',trinkt:'trinken'};
export function Reader({words,text}){
 const [word,show]=useState(null);
 const index=useMemo(()=>{
  const map=new Map();
  for(const w of words){
   map.set(w.w,map.get(w.w)||w);
   if(w.pl&&!map.has(w.pl))map.set(w.pl,w);
  }
  return map;
 },[words]);
 function find(token){
  const key=norm(token);
  return index.get(token)||index.get(key)||index.get(forms[key])||index.get(token.charAt(0).toUpperCase()+token.slice(1));
 }
 const tokens=text.split(/([a-zäöüß-]+)/gi);
 return <>
 {window.speechSynthesis&&<button onClick={()=>speak(text)}>Послушать текст</button>}
 <p>Нажми на подчёркнутое слово для разбора.</p>
 <p class="de-text" lang="de">{tokens.map((token,i)=>{
 if(i%2===0)return token;
 const w=find(token);
 return w?<button key={i} aria-pressed={word===w} onClick={()=>show(w)}>{token}</button>:token;
 })}</p>{word&&<Entry w={word}/>}</>;
}
export function Personal({words}){
 const [text,edit]=useState('');
 return <details><summary>Читать свой немецкий текст</summary>
 <p>Вставь до 5 000 знаков. Текст остаётся в этой вкладке.</p>
 <textarea rows="5" aria-label="Свой текст" maxLength={5000} value={text} onInput={e=>{window.speechSynthesis?.cancel();edit(e.target.value)}}/>
 {text.trim()&&<Reader key={text} words={words} text={text}/>}</details>;
}
import {materialBank} from './materials.js';
import {shuffle} from './lex.js';
import {updateSettings} from '../../lib/store.js';
import {useEffect} from 'preact/hooks';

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
   if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable=true]')||document.querySelector('[role=dialog]'))return;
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
 {failed&&<p>Проверь доступность немецкого голоса на устройстве.</p>}</>:kind==='read'?<Reader words={words} text={text}/>:<p class="de-text" lang="de">{text}</p>)}
 <h3>{q}</h3>
 {choices.map((x,i)=><button key={i} disabled={ok} class="de-opt" aria-pressed={x===answer} onClick={()=>choose(x)}>{i+1} · {x}</button>)}
 {answer!==null&&<div aria-live="polite"><strong>{ok?'Верно!':'Попробуй ещё раз'}</strong>
 {de&&<p lang="de">{de}</p>}<p>{why}</p>{en&&settings.value.trilingual&&<p lang="en">{en}</p>}</div>}
 <button onClick={next}>Дальше →</button>
 </section>
}
