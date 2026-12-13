import {useEffect,useRef,useState} from 'preact/hooks';
import {GlossText} from '../../components/index.js';
import {LEVELS} from '../../lib/labels.js';
import {settings} from '../../lib/store.js';
import {useHotkeys} from '../../lib/hotkeys.js';
import {playSentence,stop} from '../../lib/speech.js';
import {material,contentReady} from '../../lib/content.js';
import {passages} from './passages.js';
import {pages,readFile} from './import.js';

function Import({open,draft}) {
  const [text,set]=useState(draft.current?.text||''),[name,title]=useState(draft.current?.name||'Мой текст'),[error,fail]=useState(''),[pending,wait]=useState(false);
  async function file(e){
    const f=e.currentTarget.files?.[0];
    e.currentTarget.value='';
    if(!f)return;
    wait(true);fail('');
    try {
      const t=await readFile(f);
      pages(t);
      title(f.name);set(t);
    } catch {fail('Не удалось прочитать файл. Проверь формат, размер и кодировку UTF-8.')}
    finally{wait(false)}
  }
  return <section class="desk panel">
    <h2>Свой текст</h2>
    <p>Файл обрабатывается в этой вкладке. Для озвучки используется голос устройства. Содержимое не сохраняется в аккаунте.</p>
    <label>TXT, DOCX, MD, CSV, SRT или VTT до 2 МБ
      <input type="file" accept=".txt,.docx,.md,.csv,.srt,.vtt" onChange={file} disabled={pending}/>
    </label>
    <textarea rows={7} placeholder="Или вставь английский текст" aria-label="Свой текст" value={text} onInput={e=>{set(e.currentTarget.value); fail('')}}/>
    <small>{text.length.toLocaleString('ru')} / 300 000 знаков</small>
    {text&&<button onClick={()=>{draft.current=null;set('');title('Мой текст');fail('')}}>Очистить</button>}
    {error&&<p role="alert">{error}</p>}
    <button class="primary" disabled={!text.trim()||pending} onClick={()=>{
      try {const parts=pages(text);draft.current={text,name};open({title:name,pages:parts})} catch(err){fail(err.message)}
    }}>Открыть текст</button>
  </section>;
}
function Check({questions}){
  const [given,record]=useState([]),[index,move]=useState(0);
  const step=questions[index];
  const answer=given[index];
  function pick(i){if(step&&answer==null)record([...given,i])}
  useHotkeys({'1':()=>pick(0),'2':()=>pick(1),'3':()=>pick(2),Enter:()=>{if(answer!=null)move(index+1)}});
  if(!step) return <div class="panel desk" role="status"><h2>Верно {given.filter((a,i)=>a===questions[i].correct).length} из {questions.length}</h2>
    <button onClick={()=>{record([]);move(0)}}>Пройти ещё раз</button></div>;
  return <section class="desk panel">
    <small>Понимание · {index+1} из {questions.length}</small>
    <h2 lang="en">{step.q}</h2>
    {step.choices.map((choice,i)=><button key={index+'-'+i} disabled={answer!=null} class={answer==null?'':step.correct===i?'correct':answer===i?'incorrect':''} onClick={()=>pick(i)}>
      <kbd>{i+1}</kbd> {choice}{answer!=null&&i===step.correct?' ✓':''}</button>)}
    {answer!=null&&<><p role="status"><strong>{answer===step.correct?'Верно. ':'Пока нет. '}</strong>{step.explain}</p>
      <button class="primary" onClick={()=>move(index+1)}>{index===questions.length-1?'Итог':'Дальше'} ↵</button></>}
  </section>
}
function Reader({item,listen,close}){
  const [index,go]=useState(0),[hidden,hide]=useState(listen),[playing,show]=useState(-1),[error,fail]=useState(''),[rate,speed]=useState(settings.value.rate||1);
  const voice=useRef(0),head=useRef(null);
  const paragraphs=item.pages?.[index]||item.paragraphs;
  function cancel(){voice.current++;stop();show(-1)}
  useEffect(()=>{
    head.current?.focus({preventScroll:true});
    if (document.scrollingElement) document.scrollingElement.scrollTop=0;
    return ()=>{voice.current++;stop()};
  },[index]);
  async function speak(from,until){
    cancel();fail('');
    const current=voice.current;
    for(let i=from;i<until;i++){
      show(i);
      for(const sentence of paragraphs[i].match(/[^.!?]+[.!?]*|[.!?]+/g)||[]){
        if(!sentence.trim())continue;
        const ok=await playSentence(sentence,{rate,onError:fail});
        if(current!==voice.current)return;
        if(!ok){show(-1);return}
      }
    }
    show(-1);
  }
  return <article class="page desk">
    <div class="desk-row"><button onClick={close}>← К текстам</button>
      {item.level&&<strong>{item.level}</strong>}</div>
    <h1 tabIndex={-1} ref={head}>{item.title}</h1>
    <div class="desk-row">
      <button class="primary" onClick={()=>playing>=0?cancel():speak(0,paragraphs.length)}>{playing>=0?'Остановить':'▶ Слушать '+(item.pages?'страницу':'текст')}</button>
      <select aria-label="Скорость чтения" value={rate} onChange={e=>{cancel();speed(Number(e.currentTarget.value))}}>
        {[0.7,0.85,1,1.15,1.3].map(r=><option value={r}>{r}×</option>)}
      </select>
      <button onClick={()=>hide(!hidden)}>{hidden?'Показать текст':'Скрыть текст'}</button>
    </div>
    {error&&<p role="alert">Озвучка недоступна. Открой текст и продолжай чтение.</p>}
    {!hidden&&<small>Нажми на слово или наведи курсор, чтобы открыть подсказку.</small>}
    {paragraphs.map((text,i)=><section key={index+'-'+i} class={'reader-line panel'+(playing===i?' current':'')}>
      {hidden&&<span class="paragraph-title">Абзац {i+1}</span>}
      <button aria-label={'Абзац '+(i+1)} onClick={()=>playing===i?cancel():speak(i,i+1)}>{playing===i?'■':'▶'} {hidden?(playing===i?'Стоп':'Слушать'):i+1}</button>
      {!hidden&&<GlossText as="p" text={text} lang="en" focusable/>}
    </section>)}
    {item.pages&&<div class="desk-row">
      <button disabled={!index} onClick={()=>{cancel();go(index-1)}}>Назад</button>
      {index+1} / {item.pages.length}
      <button disabled={index+1===item.pages.length} onClick={()=>{cancel();go(index+1)}}>Вперёд</button>
    </div>}
    {item.questions&&<Check questions={item.questions}/>}
  </article>
}
export default function Reading({query={}}){
  const draft=useRef(null);
  const [filter,choose]=useState(''),[ready,set]=useState(false),[active,open]=useState(null),[mode,change]=useState(query.listen==='1'?'audio':'read');
  useEffect(()=>{contentReady.then(()=>set(true))},[]);
  const list=passages.filter(p=>!filter||filter===p.level);
  if(active)return <Reader item={active} listen={mode==='audio'} close={()=>open(null)}/>;
  return <section class="page desk">
    <h1>Чтение</h1>
    <div class="desk-row reader-modes">{['Читать','Слушать','Свой текст'].map((l,i)=>{
      const m=['read','audio','own'][i];
      return <button aria-pressed={mode===m} onClick={()=>change(m)}>{l}</button>;
    })}</div>
    {mode==='own'?<Import open={open} draft={draft}/>:<>
      <p>{mode==='audio'?'Послушай текст без подсказок. Открой расшифровку, когда будешь готов.':'Прочитай два абзаца и ответь на вопросы. Тренируй поиск деталей и выводы по тексту в стиле SAT и IELTS.'}</p>
      <div class="desk-row reader-levels">{['',...LEVELS].map(l=><button aria-pressed={filter===l} onClick={()=>choose(l)}>{l||'Все'}</button>)}</div>
      <div class="reading-grid">{ready&&list.map(item=>{
        const p=material('reading:'+item.id,item);
        return <button class="reading-card" key={p.id} onClick={()=>open(p)}>
          <small>{p.level} · {Math.ceil(p.paragraphs.join(' ').split(/\s+/).length/90)} мин чтения</small>
          <strong lang="en">{p.title}</strong>
          <small>{p.questions.length} вопроса →</small>
        </button>
      })}</div>
    </>}
  </section>;
}
