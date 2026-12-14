import {useState,useEffect} from 'preact/hooks';
import {FolderPlus} from 'lucide-preact';
import {api} from '../lib/api.js';
import {user} from '../lib/store.js';
import {Button,Dialog} from '../components/index.js';
import './community.css';

export const endpoint='/api/community/folders';
export function saveFolder(f,patch={}){
 return api.post(endpoint,{folder:f.id,revision:f.revision,course:f.course,name:f.name,items:f.items,published:f.published,...patch});
}
export function message(e){
 if(e.status===409)return 'Подборка уже изменилась. Открой её заново.';
 if(e.status===401)return 'Войди в профиль и повтори.';
 if(e.status===400)return 'Проверь название и размер. До 300 слов в подборке и 100 подборок на язык.';
 return 'Не удалось сохранить. Проверь подключение и попробуй снова.';
}
export function NewFolder({course,items=[],onSave}){
 const [name,edit]=useState(''),[busy,wait]=useState(false),[error,fail]=useState('');
 async function create(){
  if(!name.trim()||busy)return;
  wait(true);fail('');
  try{const f=await saveFolder({course,name:name.trim(),items,published:false});edit('');onSave(f)}
  catch(e){fail(message(e))}
  finally{wait(false)}
 }
 return <div class="community"><div class="comm-line">
 <input class="input" placeholder="Например, путешествия" aria-label="Название новой подборки" maxLength={80}
  value={name} onInput={e=>edit(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();create()}}}/>
 <Button type="button" onClick={create} disabled={!name.trim()||busy}>{items.length?'Создать и добавить':'Создать'}</Button>
 </div>{error&&<p role="alert">{error}</p>}</div>
}
export function FolderButton({itemKey,name}){
 const [open,show]=useState(false);
 const course=itemKey.startsWith('de:')?'de':'en';
 return <>
 <Button type="button" variant="secondary" icon={FolderPlus} onClick={()=>show(true)}>В подборку</Button>
 {open&&<Dialog open title={'Подборки · '+name} onClose={()=>show(false)}>
 {user.value?<Picker key={user.value.id} course={course} itemKey={itemKey}/>:<p><a href="#/account">Войди в профиль</a>, чтобы создавать подборки и пользоваться ими на разных устройствах.</p>}
 <a href={course==='de'?'#/folders?course=de':'#/folders'} onClick={()=>show(false)}>Перейти ко всем подборкам</a>
 </Dialog>}</>
}
function Picker({course,itemKey}){
 const [folders,set]=useState(null),[busy,wait]=useState(false),[error,fail]=useState('');
 useEffect(()=>{api.get(endpoint+'?course='+course).then(set,()=>fail('Не удалось открыть подборки.'))},[course]);
 async function toggle(f){
  const has=f.items.includes(itemKey);
  const items=has?f.items.filter(k=>k!==itemKey):[...f.items,itemKey];
  wait(true);fail('');
  try{
   const next=await saveFolder(f,{items,published:f.published&&items.length>0});
   set(list=>list.map(x=>x.id===f.id?next:x));
  }catch(e){fail(message(e))}
  finally{wait(false)}
 }
 return <div class="community">
 <p>Новые подборки видишь только ты. Изменения в открытых сразу увидят другие.</p>
 <NewFolder course={course} items={[itemKey]} onSave={f=>set(list=>[f,...(list||[])])}/>
 {error&&<p role="alert">{error}</p>}
 {!folders&&!error&&<p>Загрузка…</p>}
 {folders?.map(f=><button type="button" class="comm-folder" disabled={busy} aria-pressed={f.items.includes(itemKey)} onClick={()=>toggle(f)} key={f.id}>
 <span>{f.items.includes(itemKey)?'✓ ':''}{f.name}</span><small>{f.published?'Открытая':'Личная'} · {f.items.length}</small></button>)}
 </div>
}
