import {useEffect,useState} from 'preact/hooks';
import {api} from '../../lib/api.js';
import {getManifest,dataUrl,detailsFileFor,rowObject} from '../../lib/data.js';
import {ROUTINE,REPETITION,HINTS} from '../guide/guide-data.js';
import {visitText,welcome} from '../../lib/content.js';
import {getShelf,getText} from '../reading/library.js';
import {scripts,editableDialogue} from '../path/dialogues.js';
import {scenes,editableScene} from '../path/reading.js';
async function raw(file) {
  const res=await fetch(dataUrl(file));
  if(!res.ok) throw Error('Материал недоступен');
  return res.json();
}
async function catalog(group) {
  if(group==='site')return [
    {scope:'lesson:welcome',label:'Приветствие',get:()=>welcome},
    {scope:'lesson:guide',label:'Гайд',get:()=>({routine:ROUTINE,paragraphs:REPETITION,items:HINTS})}
  ];
  if(group==='reading') {const shelf=await getShelf();return shelf.texts.map(o=>({scope:'reading:'+o.id,label:o.level+' · '+o.title,get:()=>getText(shelf,o.id,true)}))}
  if(group==='dialogue') return scripts.map(s=>({scope:'story:dialogue-'+s[1],label:s[1],get:()=>editableDialogue(s)}));
  if(group==='story') return scenes.map(s=>({scope:'story:'+s[0],label:s[0],get:()=>editableScene(s)}));
  const m=await getManifest();
  if (group==='grammar'||group==='practice'||group==='speaking') {
    const index=await raw(m.files.lessons);
    return index[group==='practice'?'grammar':group].filter(r=>group!=='practice'||r.practice)
      .map(r=>({scope:'lesson:'+r.id,label:r.title+' · '+r.subtitle,get:()=>raw(group==='practice'?r.practice:r.file)}));
  }
  const data=await raw(m.files[group]);
  if(data.entries) return data.entries.map(r=>({scope:'word:'+r.id,label:r.en+' · '+r.ru,get:()=>[r,data.lexicon?.[r.id]]}));
  return data.rows.map(row=>{
    const [id,en,ru,level,,ix]=row;
    return {scope:'word:'+id,label:en+' · '+ru,get:async()=>{
      if(group!=='search') return rowObject(row,data.fields);
      const [l,d]=await Promise.all([raw(m.files.levels[level]),raw(detailsFileFor(m,level,ix))]);
      return [l.words.find(r=>r.id===id),d[id]];
    }};
  });
}
const groups={search:'Словарь',colloc:'Коллокации',phrasal:'Фразовые глаголы',images:'С картинок',grammar:'Грамматика',practice:'Практика',speaking:'Разговор',story:'Сюжеты',dialogue:'Диалоги',reading:'Чтение',site:'Тексты сайта'};
export default function Editor({fail}) {
  const [proposals,review]=useState([]),[reviewer,assign]=useState('');
  const [limit,more]=useState(50);
  const [group,groupTo]=useState('search'),[items,list]=useState([]),[edits,set]=useState([]),[history,show]=useState([]);
  const [q,query]=useState(''),[target,choose]=useState(null),[lines,load]=useState([]),[draft,write]=useState(null),[note,say]=useState('');
  function refresh() {return Promise.all([api.get('/api/admin/proposals').then(review),api.get('/api/admin/content').then(set),api.get('/api/admin/history').then(show)])}
  useEffect(()=>{refresh().catch(fail)},[]);
  useEffect(()=>{
    let live=true;
    list([]); choose(null);query('');write(null);
    catalog(group).then(rows=>{if(live)list(rows)},fail);
    return ()=>{live=false};
  },[group]);
  useEffect(()=>{
    let live=true;
    load([]);write(null);
    if(target) Promise.resolve().then(()=>target.get()).then(obj=>{
      const fields=new Map();
      visitText(structuredClone(obj),(v,k)=>{if(v.length<=6000)fields.set(v,k);return v});
      if(live) load([...fields]);
    }).catch(fail);
    return ()=>{live=false};
  },[target]);
  const current=(scope,original)=>edits.find(r=>r.scope===scope&&r.original===original);
  function edit(scope,original,value) {
    const prev=current(scope,original);
    write({scope,original,revision:prev?.id??0,replacement:value??prev?.replacement??original});
    say('');
  }
  async function save(e) {
    e.preventDefault();
    try {
      if(draft.scope.startsWith('story:') && draft.original.split('@').length!==draft.replacement.split('@').length)
        throw Error('Сохрани знак @ для подстановки слова.');
      await api.post('/api/admin/content',{...draft,reviewer});
      write(null);say('Правка отправлена на проверку. Она появится на сайте после одобрения.');
      await refresh();
    }catch(err){ fail(err); refresh().catch(fail) }
  }
  useEffect(()=>more(50),[group,q]);
  const term=q.trim().toLowerCase();
  const matches=term ? items.filter(r=>r.label.toLowerCase().includes(term)) : items;
  return <section class="desk">
    <h2>Редактор материалов</h2>
    <p>Меняется выбранный фрагмент во всех его повторениях внутри одного материала. Исправляя вопрос, проверь и ключ к нему.</p>
    {note&&<p role="status">{note}</p>}
    {draft ? <form onSubmit={save} class="desk">
      <small>{draft.scope}</small><p>Исходный текст</p><blockquote>{draft.original}</blockquote>
      <textarea rows={7} maxLength={6000} required aria-label="Новый текст" value={draft.replacement} onInput={e=>write({...draft,replacement:e.currentTarget.value})}/>
      <label>Номер другого проверяющего с подтверждённой почтой из раздела аккаунтов<input required pattern="[0-9]+" value={reviewer} onInput={e=>assign(e.currentTarget.value)}/></label>
      <div class="desk-row"><button class="primary">Отправить на проверку</button>
      <button type="button" onClick={()=>write({...draft,replacement:draft.original})}>Вернуть исходный текст</button>
      <button type="button" onClick={()=>write(null)}>Отмена</button></div>
    </form> : <>
      <details><summary>Проверка правок</summary>{proposals.map(p=><p key={p.id}>{p.scope} · {p.replacement} · проверяющий № {p.reviewer} · {p.decision?({approved:'одобрено',rejected:'отклонено',withdrawn:'отозвано'})[p.decision]:<button onClick={()=>api.post('/api/review',{id:p.id,decision:'withdrawn'}).then(refresh).catch(fail)}>Отозвать</button>}</p>)}</details>
      <details><summary>История публикаций · последние 100</summary>
        {history.map(h=><button key={h.id} onClick={()=>edit(h.scope,h.original,h.replacement)}>Версия {h.id} · автор № {h.editor} · проверка {h.reviewer??"до внедрения"} · {h.scope} · {new Date(h.created_at).toLocaleString('ru')} · {h.replacement}</button>)}
      </details>
      <select aria-label="Тип материала" value={group} onChange={e=>groupTo(e.currentTarget.value)}>{Object.entries(groups).map(([v,n])=><option value={v}>{n}</option>)}</select>
      {!target ? <>
        <input type="search" placeholder="Название, слово или перевод" value={q} onInput={e=>query(e.currentTarget.value)}/>
        <small>{items.length?'Найдено '+matches.length:'Загрузка…'}</small>
        {matches.slice(0,limit).map(r=><button key={r.scope} onClick={()=>{query("");choose(r)}}>{r.label}</button>)}
        {matches.length>limit&&<button onClick={()=>more(limit+50)}>Показать ещё</button>}
      </> : <>
        <button onClick={()=>{query("");choose(null)}}>← К выбору материала</button><strong>{target.label}</strong>
        <input type="search" aria-label="Искать по фрагментам" placeholder="Найти фрагмент" onInput={e=>query(e.currentTarget.value)} value={q}/>
        {lines.filter(([v])=>v.toLowerCase().includes(q.trim().toLowerCase())).map(([v,name])=>
          <button key={v} onClick={()=>edit(target.scope,v)}><small>{name} · </small>{current(target.scope,v)?.replacement??v}</button>)}
      </>}
    </>}
  </section>;
}
