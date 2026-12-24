import {useEffect,useState} from 'preact/hooks';
import {api} from '../../lib/api.js';
import {POS,LEVELS} from '../../lib/labels.js';
const labels={pending:'На разборе',review:'На проверке',published:'Опубликованы',duplicate:'Уже в словаре',rejected:'Отклонены'};
const url='/api/admin/word-suggestions';
export function WordRequests({fail}){
  const [state,choose]=useState('pending'),[offset,page]=useState(0),[rows,set]=useState(null);
  const [version,refresh]=useState(0),[busy,wait]=useState(false),[message,say]=useState('');
  useEffect(()=>{
    let live=true; set(null);
    api.get(url+'?state='+state+'&offset='+offset).then(v=>{
      if(!live)return;
      if(!v.length&&offset)page(Math.max(0,offset-30));
      else set(v);
    },e=>{if(live)fail(e)});
    return ()=>{live=false};
  },[state,offset,version]);
  async function copy(){
    wait(true);say('');
    try{
      const all=await api.get(url+'/list');
      if(!all.length){say('Новых слов пока нет.');return}
      await navigator.clipboard.writeText(all.map(r=>r.spelling+'\t'+r.votes).join('\n'));
      say('Скопировано слов · '+all.length+'. Рядом с каждым стоит, сколько раз оно встретилось.');
    }catch(e){if(e?.name==='NotAllowedError')say('Браузер не дал доступ к буферу обмена.');else fail(e)}finally{wait(false)}
  }
  async function send(id,action,fields={}){
    wait(true);say('');
    try{
      const res=await api.post(url,{id,action,...fields});
      say(res.state==='review'?'Отправлено на проверку. Второй редактор увидит статью в профиле.':labels[res.state]);
      refresh(n=>n+1);
    }catch(e){fail(e)}finally{wait(false)}
  }
  return <section class="desk">
    <h2>Предложения слов</h2>
    <p>Сюда попадают слова, которых нет в словаре: из своих текстов учеников, из «Моих слов» и из нажатий при чтении. Кто их прислал, не сохраняется. Повторы объединены. </p>
    <p>Подготовь статью и передай её на проверку. После одобрения она появится в общем словаре при следующем открытии сайта.</p>
    <div class="desk-row">{Object.entries(labels).map(([v,label])=><button key={v} disabled={busy} aria-pressed={state===v} onClick={()=>{choose(v);page(0);say('')}}>{label}</button>)}
      <button onClick={()=>refresh(n=>n+1)}>Обновить</button>
      <button disabled={busy} onClick={copy}>Скопировать весь список</button></div>
    {message&&<p role="status">{message}</p>}
    {!rows?<p role="status">Загружаем…</p>:!rows.length?<p>Заявок пока нет.</p>:rows.slice(0,30).map(r=>
      <article key={r.id} class="panel desk">
        <h3 lang="en">{r.spelling}</h3>
        <small>Запросов · {r.votes}{r.anonymous_count>0 && <> · анонимных отправок {r.anonymous_count}</>}</small>
        {state==='published'&&<a href={'#/word/'+encodeURIComponent(r.word_id)}>Открыть статью</a>}
        {state==='review'&&<p>Проверка № {r.proposal} · отозвать можно в разделе «Материалы».</p>}
        {state==='rejected'&&<button disabled={busy} onClick={()=>send(r.id,'reopen')}>Вернуть на разбор</button>}
        {state==='pending'&&<details><summary>Подготовить статью</summary>
          <form class="desk" onSubmit={e=>{e.preventDefault();send(r.id,'submit',Object.fromEntries(new FormData(e.currentTarget)))}}>
            <label>Уровень<select required name="level"><option value="">Выбери уровень</option>{LEVELS.map(l=><option key={l}>{l}</option>)}</select></label>
            <label>Часть речи<select required name="pos"><option value="">Выбери часть речи</option>{Object.entries(POS).map(([code,p])=><option key={code} value={code}>{p.label}</option>)}</select></label>
            {[['ru','Перевод'],['def','Значение на английском'],['ex','Пример на английском'],['exRu','Перевод примера'],['reviewer','Номер другого проверяющего с подтверждённой почтой']].map(([key,title])=>
             <label key={key}>{title}<input name={key} required maxLength={key==='ru'?240:key==='reviewer'?18:300}/></label>)}
            <button disabled={busy} class="primary">Передать на проверку</button>
          </form>
        </details>}
        {state==='pending'&&<button disabled={busy} onClick={()=>send(r.id,'reject')}>Отклонить</button>}
      </article>)}
    <div class="desk-row"><button disabled={busy||!offset} onClick={()=>page(offset-30)}>Назад</button>
      <button disabled={busy||!(rows?.length>30)} onClick={()=>page(offset+30)}>Дальше</button></div>
  </section>
}