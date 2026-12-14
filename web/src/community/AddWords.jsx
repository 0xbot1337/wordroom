import {useMemo,useState} from 'preact/hooks';
import {Button,Dialog} from '../components/index.js';
import {german,progress} from '../lib/store.js';
import {getSearch} from '../lib/data.js';
import {useAsync} from '../lib/hooks.js';
import {loadCollection,resolveItems} from '../study/adapters.js';
import {loadWords,label,norm} from '../views/german/lex.js';

const sources={words:'Слова',colloc:'Коллокации',phrasal:'Фразовые глаголы',images:'С картинок',favorites:'Избранное'};
async function candidates(course,source){
 if(course==='de'){
  const all=await loadWords();
  return all.filter(w=>source!=='favorites'||german.peek().get(w.id)?.saved)
   .map(w=>({key:'de:'+w.id,en:label(w),ru:w.ru}));
 }
 if(source==='favorites'){
  const keys=[...progress.peek()].filter(([k,v])=>v.fav&&!k.startsWith('custom:')).map(([k])=>k);
  return [...(await resolveItems(keys)).values()];
 }
 if(source!=='words')return (await loadCollection(source)).items;
 const {rows,col}=await getSearch();
 return rows.map(row=>({key:'words:'+row[col.id],en:row[col.en],ru:row[col.ru]}));
}
export function AddWords({folder,save,close,busy,error}){
 const [chosen,pick]=useState([]),[query,search]=useState(''),[source,change]=useState('words');
 const result=useAsync(()=>candidates(folder.course,source),[folder.course,source]);
 const remaining=300-folder.items.length;
 const hits=useMemo(()=>{
  const q=norm(query);
  const existing=new Set(folder.items);
  const groups=[[],[],[]];
  for(const w of result.data||[]){
   if(existing.has(w.key))continue;
   const en=norm(w.en||''),ru=norm(w.ru||'');
   if(!q||en===q||ru===q)groups[0].push(w);
   else if(en.startsWith(q)||ru.startsWith(q))groups[1].push(w);
   else if(en.includes(q)||ru.includes(q))groups[2].push(w);
   if(groups[0].length>=50)break;
  }
  return groups.flat().slice(0,50);
 },[folder,result.data,query]);
 return <Dialog open title={'Добавить · '+folder.name} onClose={close}
  footer={<Button disabled={busy||!chosen.length} onClick={()=>save({items:[...folder.items,...chosen]})}>Добавить · {chosen.length}</Button>}>
  <div class="community">
  <div class="row">{Object.entries(sources).filter(([k])=>folder.course==='en'||['words','favorites'].includes(k))
   .map(([k,v])=><button type="button" class="comm-pill" key={k} aria-pressed={k===source} onClick={()=>{change(k);search('')}}>{v}</button>)}</div>
  <div class="comm-line"><input class="input" type="search" placeholder="Слово или перевод" aria-label="Слово или перевод" value={query} onInput={e=>search(e.target.value)}/></div>
  <small>{folder.published?'Изменения увидят все. ':''}Можно добавить ещё {remaining-chosen.length}. Показаны первые 50 совпадений.</small>
  {chosen.length>0&&<button class="comm-link" type="button" onClick={()=>pick([])}>Снять выделение</button>}
  {error&&<p role="alert">{error}</p>}
  {result.error?<Button onClick={result.reload}>Повторить загрузку</Button>:result.loading?<p>Загрузка…</p>:!hits.length?<p>Нет новых совпадений.</p>:hits.map(w=>{
   const selected=chosen.includes(w.key);
   return <button type="button" key={w.key} class="comm-folder" aria-pressed={selected} disabled={!selected&&chosen.length>=remaining}
    onClick={()=>pick(selected?chosen.filter(k=>k!==w.key):[...chosen,w.key])}>
    <strong>{selected?'✓ ':''}{w.en}</strong><small>{w.ru}</small>
   </button>
  })}
  </div>
 </Dialog>
}
