import {useState,useEffect} from 'preact/hooks';
import {Folder,Globe,Lock,Trash2} from 'lucide-preact';
import {api} from '../lib/api.js';
import {user} from '../lib/store.js';
import {useAsync} from '../lib/hooks.js';
import {navigate} from '../lib/router.js';
import {Button,ConfirmDialog,Translation} from '../components/index.js';
import Report from '../components/Report.jsx';
import {resolveItems,parseKey} from '../study/adapters.js';
import {SessionPlayer} from '../study/SessionPlayer.jsx';
import {label,loadWords,shuffle} from '../views/german/lex.js';
import {Session,Entry} from '../views/german/Session.jsx';
import '../views/german/german.css';
import {AddWords} from './AddWords.jsx';
import {endpoint,message,saveFolder,NewFolder} from './FolderButton.jsx';

const link=(course,id)=>'/folders?course='+course+(id?'&folder='+id:'');
export default function Folders({query={}}){
 const course=query.course==='de'?'de':'en';
 return <Screen key={[course,query.folder,user.value?.id].join('/')} course={course} id={query.folder}/>;
}
function Screen({course,id}){
 const signed=!!user.value;
 const [shared,change]=useState(!signed),[page,go]=useState(0),[filter,search]=useState('');
 const [q,set]=useState('');
 useEffect(()=>{const timer=setTimeout(()=>{set(filter);go(0)},280);return ()=>clearTimeout(timer)},[filter]);
 const url=endpoint+'?course='+course;
 const mine=useAsync(()=>signed?api.get(url):[],[signed]);
 const current=useAsync(()=>id?api.get(url+'&folder='+encodeURIComponent(id)):null,[id]);
 const list=useAsync(()=>shared&&!id?api.get(url+'&scope=public&page='+page+'&q='+encodeURIComponent(q)):[],[shared,page,q,id]);
 const open=f=>navigate(link(course,f.id));
 const data=shared?list:mine;
 const rows=data.data||[];
 const de=course==='de';
 if(id&&current.data&&!mine.loading){
  return <Detail key={id} initial={current.data} mine={mine.data?.some(f=>f.id===id)} />;
 }
 return <div class="page community comm-page">
 <div class="row"><a href={de?'#/de':'#/library'}>← {de?'Немецкий':'Словарь'}</a>
 <a href={'#'+link(de?'en':'de')}>{de?'Английские подборки':'Немецкие подборки'}</a></div>
 <h1>Подборки · {de?'Deutsch':'English'}</h1>
 {id?<p>{current.error?'Подборка недоступна или её сделали личной.':'Открываем подборку…'} <a href={'#'+link(course)}>К списку</a></p>:<>
 <div class="row">
 {signed&&<Button variant={!shared?'primary':'secondary'} icon={Folder} onClick={()=>change(false)}>Мои</Button>}
 <Button variant={shared?'primary':'secondary'} icon={Globe} onClick={()=>change(true)}>Общие</Button>
 </div>
 {!signed&&<p><a href="#/account">Войди</a>, чтобы создавать подборки и сохранять копии.</p>}
 {shared?<input type="search" class="input" placeholder="Поиск по названию" aria-label="Поиск по названию" value={filter} onInput={e=>search(e.target.value)}/>:
 <section class="panel"><h2>Новая личная подборка</h2><NewFolder course={course} onSave={open}/>
 <small>Открой слово и нажми «В подборку». Одно слово можно добавить в несколько папок.</small></section>}
 {data.loading?<p role="status">Загрузка…</p>:data.error?<Button onClick={data.reload}>Повторить загрузку</Button>:
 !rows.length?<p>{shared?'Пока нет подходящих подборок.':'Здесь появятся твои подборки.'}</p>:
 <div class="comm-grid">{rows.slice(0,shared?20:100).map(f=><a key={f.id} class="comm-card panel" href={'#'+link(course,f.id)}>
 {f.published?<Globe size={20}/>:<Lock size={20}/>}<strong>{f.name}</strong>
 <small>{f.published?'Открытая':'Личная'} · Слов и фраз — {f.items.length}</small></a>)}</div>}
 {shared&&<div class="row">{page>0&&<Button onClick={()=>go(page-1)}>Назад</Button>}{rows.length>20&&<Button onClick={()=>go(page+1)}>Дальше</Button>}</div>}
 </>}
 </div>
}

async function materialize(f){
 if(f.course!=='de')return {map:await resolveItems(f.items)};
 const words=await loadWords();
 const keys=new Set(f.items);
 return {words,map:new Map(words.filter(w=>keys.has('de:'+w.id)).map(w=>['de:'+w.id,w]))};
}
function Detail({initial,mine}){
 const [f,set]=useState(initial),[title,edit]=useState(initial.name),[busy,wait]=useState(false),[error,fail]=useState('');
 const [adding,showPicker]=useState(false);
 const [action,ask]=useState(''),[run,start]=useState(null),[notice,say]=useState('');
 const de=f.course==='de',back=link(f.course);
 const {data,error:loadError,reload}=useAsync(()=>materialize(f),[f.items.join('|')]);
 const items=f.items.map(k=>data?.map.get(k)).filter(Boolean);
 async function change(patch){
  wait(true);fail('');ask('');say('');
  try{
   const next=await saveFolder(f,patch);
   if(patch.remove)navigate(back,{replace:true});else {set(next);showPicker(false)}
  }catch(e){fail(message(e))}
  finally{wait(false)}
 }
 async function copy(){
  wait(true);fail('');
  try{
   const next=await saveFolder({course:f.course,items:f.items,name:f.name,published:false});
   navigate(link(f.course,next.id));
  }catch(e){fail(message(e))}
  finally{wait(false)}
 }
 async function share(){
  try{await navigator.clipboard.writeText(location.origin+location.pathname+'#'+link(f.course,f.id));say('Ссылка скопирована')}
  catch{say(location.origin+location.pathname+'#'+link(f.course,f.id))}
 }
 if(run)return de?<div class="de-school"><button onClick={()=>start(null)}>← К подборке</button>
  <Session selection={run.items} mode="translate" words={data.words} finish={()=>start(null)}/></div>:
  <SessionPlayer queue={run.items} mode="practice" exercise={run.mode} title={f.name} homeLabel="К подборке" onExit={()=>start(null)}/>;
 return <div class="page community comm-page">
 <a href={'#'+back}>← Подборки</a>
 <h1>{f.name}</h1>
 <small>{f.published?'Открыта всем по ссылке и в каталоге':'Только для тебя'} · {f.items.length} / 300</small>
 {mine?<section class="panel">
 <div class="comm-line">
 <input aria-label="Название подборки" class="input" value={title} maxLength={80} onInput={e=>edit(e.target.value)}/>
 <Button variant="secondary" disabled={busy||!title.trim()||title.trim()===f.name} onClick={()=>change({name:title.trim()})}>Переименовать</Button></div>
 <div class="row">
 <Button variant="secondary" disabled={busy||!f.items.length} icon={f.published?Lock:Globe} onClick={()=>f.published?change({published:false}):ask('publish')}>{f.published?'Сделать личной':'Опубликовать'}</Button>
 <Button variant="ghost" icon={Trash2} disabled={busy} onClick={()=>ask('delete')}>Удалить</Button>
 <Button disabled={busy||f.items.length>=300} onClick={()=>showPicker(true)}>Добавить слова</Button></div>
 {adding&&<AddWords folder={f} save={change} busy={busy} error={error} close={()=>showPicker(false)}/>}
 {!f.items.length&&<p>Выбери слова здесь или открой статью в словаре и нажми «В подборку».</p>}
 {action&&<ConfirmDialog open onClose={()=>ask('')} title={action==='publish'?'Открыть доступ всем?':'Удалить подборку?'}
  text={action==='publish'?'Название и состав станут видны всем. Проверь, что в названии нет личных данных. Другие смогут сохранить копию. Заметки и прогресс останутся личными.':'Слова, заметки и прогресс останутся в словаре.'}
  confirmLabel={action==='publish'?'Опубликовать':'Удалить'} onConfirm={()=>change(action==='publish'?{published:true}:{remove:true})}/>}
 </section>:<div class="row">{user.value?<><Button disabled={busy} onClick={copy}>Сохранить личную копию</Button><Report target={'folder #'+f.id+' · '+f.name}/></>:<a href="#/account">Войти и сохранить копию</a>}</div>}
 {error&&<p role="alert">{error}</p>}
 <div class="row">{items.length>0&&<>
 <Button onClick={()=>start({items:shuffle(items),mode:'quiz'})}>Тренировать</Button>
 {!de&&<Button variant="secondary" onClick={()=>start({items:shuffle(items),mode:'cards'})}>Карточки</Button>}</>}
 {f.published&&<Button variant="secondary" onClick={share}>Скопировать ссылку</Button>}</div>
 <span role="status">{notice}</span>
 {loadError?<Button onClick={reload}>Загрузить слова ещё раз</Button>:!data?<p>Загрузка…</p>:f.items.map(k=>{
  const w=data.map.get(k),{c,id}=parseKey(k);
  return <div key={k} class="comm-item">
   {!w?<span>Запись недоступна</span>:de?<details><summary>{label(w)}</summary><Entry w={w}/></details>:
    <div><a href={'#/word/'+encodeURIComponent(id)+'?c='+c}>{w.en}</a> <Translation text={w.ru}/></div>}
   {mine&&<Button variant="ghost" disabled={busy} aria-label={'Убрать из подборки · '+(w?.en||w?.w||k)} onClick={()=>{
    const items=f.items.filter(x=>x!==k);change({items,published:f.published&&items.length>0});
   }}>Убрать</Button>}
  </div>;
 })}
 </div>
}
