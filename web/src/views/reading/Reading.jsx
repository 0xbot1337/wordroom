import {SuggestWords} from '../../components/SuggestWords.jsx';
import {reportText,sharingWords} from '../../lib/word-reports.js';
import {saveBook,savedBook,dropBook,position,owner} from './reader-state.js';
import './book.css';
import {useEffect,useRef,useState} from 'preact/hooks';
import {GlossText,TextSize,sizeStyle} from '../../components/index.js';
import {LEVELS} from '../../lib/labels.js';
import {settings,theory,updateTheory} from '../../lib/store.js';
import {useAsync} from '../../lib/hooks.js';
import {pageTitle} from '../../lib/ui.js';
import {useHotkeys} from '../../lib/hotkeys.js';
import {navigate} from '../../lib/router.js';
import {playSentence,stop} from '../../lib/speech.js';
import {contentReady} from '../../lib/content.js';
import {getShelf,getText} from './library.js';
import {withResult} from './results.js';
import {recordActivity} from '../../lib/study.js';
import {Shelf} from './Shelf.jsx';
import {TextWords} from './TextWords.jsx';
import {pages,readFile} from './import.js';
import {addBook,bookFromFile,getBook,listBooks,makeBook,removeBook,splitChapters} from './books.js';
import {BookPrep,BookShelf,BookTools} from './Books.jsx';
import {placeIn,withPlace} from '../../lib/book-marks.js';
import {NoVoice} from '../../study/kit/Dialogue.jsx';
import {ProofPicker,sentencesOf} from '../../study/kit/Quiz.jsx';

function Import({open,openBook,draft,erase}) {
  const [text,set]=useState(draft.current?.text||''),[name,title]=useState(draft.current?.name||'Мой текст'),[error,fail]=useState(''),[pending,wait]=useState(false);
  async function file(e){
    const f=e.currentTarget.files?.[0];
    e.currentTarget.value='';
    if(!f)return;
    wait(true);fail('');
    try {
      await openBook(await bookFromFile(f,readFile));
    } catch(err) {fail(/[а-яё]/i.test(err?.message)?err.message:'Не удалось прочитать файл. Проверь формат, размер и кодировку UTF-8.')}
    finally{wait(false)}
  }
  return <section class="desk panel">
    <h2>Свой текст</h2>
    <p>Книги хранятся только в этом браузере, для текущего профиля. Место, закладки и цитаты синхронизируются с аккаунтом: открой тот же файл на другом устройстве и продолжай с той же страницы. На общем компьютере удали книгу перед уходом.</p>
    <label>EPUB, PDF с текстом, TXT, DOCX, MD, CSV, SRT или VTT
      <input type="file" accept=".epub,.pdf,.txt,.docx,.md,.csv,.srt,.vtt" onChange={file} disabled={pending}/>
    </label>
    <textarea rows={7} placeholder="Или вставь английский текст" aria-label="Свой текст" value={text} onInput={e=>{set(e.currentTarget.value); fail('')}}/>
    <small>{text.length.toLocaleString('ru')} знаков</small>
    {text&&<button onClick={()=>{erase();draft.current=null;set('');title('Мой текст');fail('')}}>Очистить</button>}
    {error&&<p role="alert">{error}</p>}
    <button class="primary" disabled={!text.trim()||pending} onClick={()=>{
      try {const parts=pages(text);if(parts.length>1){openBook(makeBook({title:name==='Мой текст'?text.trim().split(/\s+/).slice(0,6).join(' '):name,chapters:splitChapters(text)}));return}draft.current={text,name};open({title:name,pages:parts})} catch(err){fail(err.message)}
    }}>Открыть текст</button>
  </section>;
}
function Check({questions,paragraphs,initial,onChange,onDone}){
  const [given,record]=useState(initial?.given||[]),[index,move]=useState(initial?.index||0);
  useEffect(()=>{onChange({given,index})},[given,index]);
  const step=questions[index];
  const answer=given[index];
  function pick(i){if(step?.choices[i]!=null&&answer==null)record([...given,i])}
  const right=given.filter((a,i)=>a===questions[i]?.correct).length;
  const complete=given.length>=questions.length;
  // The result is kept once, when the last question is answered, not when the summary is opened again.
  const counted=useRef(complete);
  useEffect(()=>{if(!complete)counted.current=false;else if(!counted.current){counted.current=true;onDone?.(right,questions.length)}},[complete]);
  useHotkeys({'1':()=>pick(0),'2':()=>pick(1),'3':()=>pick(2),'4':()=>pick(3),Enter:()=>{if(answer!=null)move(index+1)}});
  if(!step) return <div class="panel desk" role="status"><h2>Верно {right} из {questions.length}</h2>
    <button onClick={()=>{record([]);move(0)}}>Пройти ещё раз</button></div>;
  return <section class="desk panel">
    <small>Понимание · {index+1} из {questions.length}</small>
    <h2 lang="en">{step.q}</h2>
    {step.choices.map((choice,i)=><button key={index+'-'+i} disabled={answer!=null} class={answer==null?'':step.correct===i?'correct':answer===i?'incorrect':''} onClick={()=>pick(i)}>
      <kbd>{i+1}</kbd> {choice}{answer!=null&&i===step.correct?' ✓':''}</button>)}
    {answer!=null&&<><p role="status"><strong>{answer===step.correct?'Верно. ':'Пока нет. '}</strong>{step.explain}</p>
      {step.evidence&&<ProofPicker key={index} paragraphs={paragraphs??[]} proof={step.evidence}/>}
      <button class="primary" onClick={()=>move(index+1)}>{index===questions.length-1?'Итог':'Дальше'} ↵</button></>}
  </section>
}
// Keep full paragraphs searchable. Only mount the expensive glossary near the viewport.
function Leaf({page,n}){
  const node=useRef(null);
  const [near,show]=useState(false);
  useEffect(()=>{
    if(typeof IntersectionObserver==='undefined'){show(true);return}
    const io=new IntersectionObserver(([entry])=>show(entry.isIntersecting),{rootMargin:'800px'});
    io.observe(node.current);
    return ()=>io.disconnect();
  },[]);
  return <section ref={node} class="book-leaf" data-page={n} aria-label={'Страница '+(n+1)}>
    <small>{n+1}</small>
    {page.map((p,i)=>near?<GlossText key={i} as="p" text={p} lang="en" focusable/>:<p lang="en" key={i}>{p}</p>)}
  </section>;
}
/**
 * Words read for the journal: a page or a text counts once, after half of the time a fast reader needs for it.
 * With the text hidden it is listening. Time with the tab in the background is not study.
 */
const logged=new Set();
function useReadingLog(item,index,hidden){
  useEffect(()=>{
    const words=(item.pages?.[index]||item.paragraphs||[]).join(' ').split(/\s+/).filter(Boolean).length;
    const key=(item.id||item.title)+'|'+index+'|'+hidden;
    let ms=0,last=Date.now();
    const tick=()=>{const now=Date.now();if(!document.hidden)ms+=Math.min(now-last,2000);last=now};
    const timer=setInterval(tick,1000);
    const save=()=>{
      tick();
      const spent=Math.min(ms,words*1200);
      if(spent<Math.max(5000,words*120)||logged.has(key))return;
      logged.add(key);
      if(hidden)recordActivity(spent,{goal:false,skill:'listening'});
      else recordActivity(spent,{goal:false,skill:'reading',amount:words});
    };
    return ()=>{clearInterval(timer);save()};
  },[item,index,hidden]);
}
/** The paragraph that is being read aloud: the sentence of the moment is marked. */
function Spoken({text,now}){
  return <p lang="en">{(text.match(/[^.!?]+[.!?]*|[.!?]+/g)||[text]).map((s,i)=><span key={i}><GlossText text={s} class={s.trim()===now?'is-spoken':''}/> </span>)}</p>;
}
function Reader({item,listen,close,onDone}){
  const init=useRef(position()).current;
  const [continuous,all]=useState(!!init?.continuous);
  const [book,toggle]=useState(init?.book??!!item.pages);
  const [local,only]=useState(true),[selected,select]=useState(''),[voices,refresh]=useState([]);
  const [check,save]=useState(init?.check);
  const root=useRef(null);
  const langVoices=voices.filter(v=>/^en[-_]/i.test(v.lang)&&(!local||v.localService===true));
  const choice=langVoices.find(v=>v.voiceURI===selected)||langVoices[0];
  const stamp=useRef(owner()).current;
  const own=!item.id&&!!item.pages;
  useEffect(()=>{
    if(!own||!sharingWords())return;
    const c=new AbortController();
    const t=setTimeout(()=>{reportText(item.pages,c.signal).catch(()=>{})},4000);
    return ()=>{clearTimeout(t);c.abort()};
  },[]);
  useEffect(()=>{
    const synth=window.speechSynthesis;
    const sync=()=>refresh(synth?.getVoices()||[]);
    sync();synth?.addEventListener?.('voiceschanged',sync);
    return ()=>synth?.removeEventListener?.('voiceschanged',sync);
  },[]);
  const [spoken,mark]=useState('');
  const auto=useRef(false);
  const [index,go]=useState(Math.min(init?.page??placeIn(theory.peek(),item.bookId)?.p??0,(item.pages?.length||1)-1)),[hidden,hide]=useState(init?.hidden??listen),[playing,show]=useState(-1),[error,fail]=useState(''),[rate,speed]=useState(settings.value.rate||1);
  const voice=useRef(0),head=useRef(null);
  const paragraphs=item.pages?.[index]||item.paragraphs;
  useReadingLog(item,index,hidden);
  useEffect(()=>{if(item.bookId)updateTheory(t=>withPlace(t,item,index))},[index]);
  const full=book&&continuous&&!hidden&&!!item.pages;
  const restored=useRef(false);
  function jump(n){
    cancel();
    if(full)root.current?.querySelector('[data-page="'+n+'"]')?.scrollIntoView({block:'start',behavior:'instant'});
    go(n);
  }
  useEffect(()=>{
    if(owner()!==stamp)return;
    const remember=()=>{
      if(owner()!==stamp)return;
      const leaf=full&&document.elementFromPoint?.(window.innerWidth/2,window.innerHeight/2)?.closest('[data-page]');
      const current=leaf?Number(leaf.dataset.page):index;
      if(leaf&&current!==index&&playing<0)go(current);
      position({active:item.id||'own',bookId:item.bookId,page:current,hidden,listen,check,book,continuous,offset:leaf?leaf.getBoundingClientRect().top:null,scroll:window.scrollY,inner:root.current?.scrollTop||0});
    };
    if(!full||!init)remember();document.addEventListener('scroll',remember,true);
    return ()=>document.removeEventListener('scroll',remember,true);
  },[index,hidden,listen,check,book,continuous,playing]);
  function cancel(){voice.current++;auto.current=false;stop();show(-1);mark('')}
  useEffect(()=>{
    if(restored.current && full)return;
    head.current?.focus({preventScroll:true});
    if (document.scrollingElement) document.scrollingElement.scrollTop=0;
    const scroll=restored.current?null:init;restored.current=true;
    const frame=requestAnimationFrame(()=>{
      if(root.current)root.current.scrollTop=scroll?.inner||0;
      if(full&&scroll?.offset!=null){
        const target=root.current?.querySelector('[data-page="'+index+'"]');
        if(target)window.scrollBy({top:target.getBoundingClientRect().top-scroll.offset,behavior:'instant'});
      }else if(scroll?.scroll)window.scrollTo(0,scroll.scroll);
    });
    return ()=>{cancelAnimationFrame(frame);voice.current++;stop()};
  },[full?null:index,full]);
  useEffect(()=>()=>{voice.current++;stop()},[]);
  // Listening goes on through the pages of a book.
  useEffect(()=>{if(auto.current){auto.current=false;speak(0,paragraphs.length,true)}},[index]);
  async function speak(from,until,on=false){
    cancel();fail('');if(!choice){fail('Нет доступного голоса');return}
    const current=voice.current;
    for(let i=from;i<until;i++){
      show(i);
      for(const sentence of paragraphs[i].match(/[^.!?]+[.!?]*|[.!?]+/g)||[]){
        if(!sentence.trim())continue;
        mark(sentence.trim());
        const ok=await playSentence(sentence,{rate,onError:fail,selectedVoice:choice});
        if(current!==voice.current)return;
        if(!ok){show(-1);mark('');return}
      }
    }
    show(-1);mark('');
    if(on&&item.pages&&index+1<item.pages.length){auto.current=true;go(index+1)}
  }
  return <article ref={root} class={"page desk sized "+(book?"reader-book":"")} style={sizeStyle(settings.value.reader)}>
    <div class="desk-row"><button onClick={close}>← К текстам</button>
      {item.level&&<strong>{item.level}</strong>}
    <button class="reader-look" aria-pressed={book} onClick={()=>toggle(!book)}>{book?'К обычному виду':'Книжный вид'}</button></div>
    {item.pages&&book&&!hidden&&<button aria-pressed={full} onClick={()=>{
      cancel();all(!continuous);
      if(!continuous)requestAnimationFrame(()=>root.current?.querySelector('[data-page="'+index+'"]')?.scrollIntoView({block:'start',behavior:'instant'}));
    }}>{full?'Листать по странице':'Показать книгу целиком'}</button>}
    <h1 tabIndex={-1} ref={head}>{item.title}</h1>
    {own&&!hidden&&(sharingWords()
      ?<p class="muted">Слова, которых нет в словаре, мы собираем без привязки к тебе, чтобы добавить их на сайт. Сам текст остаётся на устройстве. <a href="#/settings">Отключить в настройках</a></p>
      :<SuggestWords pages={item.pages}/>)}
    <div class="desk-row reader-tools">
      <button disabled={!choice} class="primary" onClick={()=>playing>=0?cancel():speak(0,paragraphs.length,true)}>{playing>=0?'Остановить':'▶ Слушать '+(item.pages?'книгу':'текст')}</button>
      <select aria-label="Скорость чтения" value={rate} onChange={e=>{cancel();speed(Number(e.currentTarget.value))}}>
        {[0.7,0.85,1,1.15,1.3].map(r=><option value={r}>{r}×</option>)}
      </select>
      <button onClick={()=>hide(!hidden)}>{hidden?'Показать текст':'Скрыть текст'}</button>
    {!hidden&&<TextSize/>}
    <details class="reader-voice"><summary>{choice?'Голос':'Нет голоса'}</summary>
      <p>{choice?choice.name+', '+(choice.localService?'на устройстве':'сетевой'):'В браузере нет английского голоса. Попробуй другой браузер или разреши сетевые голоса.'}</p>
      <label><input type="checkbox" checked={local} onChange={()=>{cancel();only(!local);select('')}}/> Только голоса устройства</label>
      <p>Сетевой голос может отправить текст поставщику синтеза. Для личных файлов оставь локальный режим.</p>
      {langVoices.length>0&&<select aria-label="Голос чтения" value={choice.voiceURI} onChange={e=>{cancel();select(e.currentTarget.value)}}>{langVoices.map(v=><option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.localService?'локальный':'сетевой'}</option>)}</select>}
    </details>
    </div>
    {!choice&&<details><summary>Почему нет голоса и что делать</summary><NoVoice/></details>}
    {item.bookId&&!hidden&&<BookTools book={item} page={index} go={jump}/>}
    {error&&<p role="alert">Озвучка недоступна. Открой текст и продолжай чтение.</p>}
    {!hidden&&<small>Нажми на слово или наведи курсор, чтобы открыть подсказку.</small>}
    {item.pages&&<nav aria-label="Страницы книги" class="desk-row book-nav">
      <button disabled={!index} onClick={()=>{jump(index- 1)}}>Назад</button>
      <label>Страница <input type="number" min="1" max={item.pages.length} key={index} value={index+1} onChange={e=>{jump(Math.min(item.pages.length,Math.max(1,Math.floor(+e.target.value||1)))-1)}}/> из {item.pages.length}</label>
      <button disabled={index+1===item.pages.length} onClick={()=>{jump(index+ 1)}}>Вперёд</button>
    </nav>}
    {full?<div class="book-scroll">{item.pages.map((p,n)=><Leaf key={n} page={p} n={n}/>)}</div>:book&&!hidden?<div class="book-leaf" lang="en">{paragraphs.map((text,i)=>playing===i?<Spoken key={index+'-'+i+'s'} text={text} now={spoken}/>:<GlossText key={index+'-'+i} as="p" text={text} lang="en" focusable/>)}</div>:paragraphs.map((text,i)=><section key={index+'-'+i} class={'reader-line panel'+(playing===i?' current':'')}>
      {hidden&&<span class="paragraph-title">Абзац {i+1}</span>}
      <button disabled={!choice} aria-label={'Абзац '+(i+1)} onClick={()=>playing===i?cancel():speak(i,i+1)}>{playing===i?'■':'▶'} {hidden?(playing===i?'Стоп':'Слушать'):i+1}</button>
      {!hidden&&(playing===i?<Spoken text={text} now={spoken}/>:<GlossText as="p" text={text} lang="en" focusable/>)}
    </section>)}
    {item.pages&&!full&&<div class="desk-row">
      <button disabled={!index} onClick={()=>{jump(index- 1)}}>Назад</button>
      {index+1} / {item.pages.length}
      <button disabled={index+1===item.pages.length} onClick={()=>{jump(index+ 1)}}>Вперёд</button>
    </div>}
    {item.source&&!hidden&&<p class="reader-source">По материалам: <a href={item.source.url} target="_blank" rel="noopener noreferrer">{item.source.name}</a>. Текст написан для Wordroom.</p>}
    {item.questions&&<Check questions={item.questions} paragraphs={item.paragraphs} initial={init?.check} onChange={save} onDone={onDone}/>}
    {item.words&&!hidden&&<TextWords item={item}/>}
  </article>
}
export default function Reading({query={}}){
  return <Library key={owner()} query={query}/>;
}
const LEVEL_KEY='wr-read-level';
function firstLevel(){
  let kept=null;
  try{kept=localStorage.getItem(LEVEL_KEY)}catch{}
  return kept===''||LEVELS.includes(kept)?kept:settings.peek().level;
}
function Library({query}){
  const draft=useRef(null);
  const shelf=useAsync(()=>getShelf(),[]);
  const [books,shelve]=useState([]),[prep,prepare]=useState(null);
  const refreshBooks=()=>listBooks().then(shelve);
  async function openOwn(id){
    const book=await getBook(id).catch(()=>null);
    if(book)open(book);else warning('Книги нет на этом устройстве. Добавь файл ещё раз.');
    return !!book;
  }
  async function openBook(book){
    position(null);
    await addBook(book).then(refreshBooks,err=>warning(/[а-яё]/i.test(err?.message)?err.message:'Места на устройстве недостаточно. Не закрывай вкладку, пока не закончишь чтение.'));
    open(book);
  }
  const [err,warning]=useState(''), [loaded,loadedBook]=useState(false);
  const [filter,choose]=useState(firstLevel),[active,open]=useState(null),[mode,change]=useState(query.listen==='1'?'audio':'read');
  // A text by its id: from the shelf, from a link (?text=…) or the one left open before a reload.
  async function openText(id){
    warning('');
    try{
      await contentReady;
      const text=await getText(shelf.data??await getShelf(),id);
      if(text){open(text);return true}
      warning('Такого текста нет. Выбери другой из списка.');
    }catch{warning('Текст не загрузился. Проверь соединение и попробуй ещё раз.')}
  }
  useEffect(()=>{
    let alive=true;
    const previous=position();
    async function resume(){
      try {draft.current=await savedBook()} catch {}
      refreshBooks().catch(()=>{});
      await contentReady;
      if(!alive)return;
      if(query.text&&previous?.active!==query.text){position(null);await openText(query.text)}
      else if(previous?.active){
        const id=previous.active;
        change(id==='own'?'own':previous.listen?'audio':'read');
        if(id!=='own'){if(await openText(id))navigate('/reading?text='+id,{replace:true})}
        else if(previous.bookId)await openOwn(previous.bookId);
        else if(draft.current) open({title:draft.current.name,pages:pages(draft.current.text)});
      }
      if(alive)loadedBook(true);
    }
    resume();return ()=>{alive=false};
  },[]);
  // The address says which text is open: «Назад» and «Чтение» in the menu lead back to the list.
  const seen=useRef(query.text);
  useEffect(()=>{
    if(!loaded||seen.current===query.text)return;
    seen.current=query.text;
    if(!query.text){if(active?.id){position(null);open(null)}}
    else if(active?.id!==query.text){position(null);openText(query.text)}
  },[query.text,loaded]);
  useEffect(()=>{
    if(!active?.id)return undefined;
    pageTitle.value=active.title;
    return ()=>{if(pageTitle.peek()===active.title)pageTitle.value=null};
  },[active]);
  if(!loaded)return <p role="status">Открываем библиотеку…</p>;
  if(active)return <>{err&&<p role="alert">{err}</p>}<Reader key={active.id??active.bookId} item={active} listen={mode==='audio'} close={()=>{position(null);open(null);if(active.id)navigate('/reading')}}
    onDone={active.id?(right,total)=>{updateTheory(t=>withResult(t,active.id,right,total));recordActivity(0)}:null}/></>;
  return <section class="page desk">
    <h1>Чтение</h1>
    <div class="desk-row reader-modes">{['Читать','Слушать','Свой текст'].map((l,i)=>{
      const m=['read','audio','own'][i];
      return <button key={m} aria-pressed={mode===m} onClick={()=>change(m)}>{l}</button>;
    })}</div>
    {err&&<p role="alert">{err}</p>}
    {mode==='own'?(prep?<BookPrep id={prep} onBack={()=>prepare(null)} onRead={page=>{position(page==null?null:{active:"own",bookId:prep,page,book:true});openOwn(prep)}}/>:<><BookShelf books={books} onOpen={id=>{position(null);openOwn(id)}} onPrepare={prepare} onRemove={id=>removeBook(id).then(refreshBooks)}/><Import openBook={openBook} open={item=>{saveBook(draft.current).catch(()=>warning('Места на устройстве недостаточно. Не закрывай вкладку, пока не закончишь чтение.'));open(item)}} draft={draft} erase={()=>{position(null);dropBook().catch(()=>warning('Не удалось удалить локальную копию'))}}/></>):<>
      <p>{mode==='audio'?'Послушай текст, не подглядывая. Расшифровку можно открыть в любой момент.':'Прочитай текст и ответь на вопросы. Любое слово открывается нажатием.'}</p>
      <Shelf shelf={shelf} level={filter} listen={mode==='audio'} onOpen={async id=>{if(await openText(id))navigate('/reading?text='+id)}} onLevel={l=>{choose(l);try{localStorage.setItem(LEVEL_KEY,l)}catch{}}}/>
    </>}
  </section>;
}
