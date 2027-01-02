import {useEffect,useState} from 'preact/hooks';
import {user} from '../../lib/auth.js';
import {api} from '../../lib/api.js';
import Quality from './Quality.jsx';
import Editor from './Editor.jsx';
import ExamBank from './ExamBank.jsx';

export default function Admin() {
  const u=user.value;
  return u?.admin ? <Panel key={u.id}/> : <section class="page"><h1>Панель управления</h1><a href="#/account">Войти в профиль владельца</a></section>;
}
function Panel() {
  const [active,open]=useState(false),[sent,send]=useState(false),[message,say]=useState(''),[busy,wait]=useState(false);
  function fail(err) {if([401,403].includes(err.status)){open(false);send(false)} say(err.message)}
  async function submit(e) {
    e.preventDefault(); wait(true);say('');
    const code=e.currentTarget.elements.code?.value;
    try {
      if(!code) { await api.post('/api/admin/code'); send(true); }
      else {await api.post('/api/admin/verify',{code}); open(true);send(false)}
    }catch(err){fail(err)} finally{wait(false)}
  }
  async function close() {
    open(false);
    try {await api.post('/api/admin/lock')} catch(err){fail(err)}
  }
  // After a reload the server may still remember the code: then the panel opens again without a new letter.
  useEffect(()=>{
    let live=true;
    api.get('/api/admin/accounts?page=0&q=').then(()=>{if(live)open(true)},()=>{});
    return ()=>{live=false};
  },[]);
  useEffect(()=>{
    if(!active)return;
    const id=setTimeout(close,30*60*1000);
    return ()=>clearTimeout(id);
  },[active]);
  return <div class="page desk"><h1>Управление Wordroom</h1>
    {message&&<p role="alert">{message} <button onClick={()=>say('')}>Закрыть</button></p>}
    {active?<Dashboard fail={fail} close={close}/>:
      <form class="desk panel" onSubmit={submit}>
        <h2>Подтверждение входа</h2>
        <p>Код из письма действует 15 минут. Панель откроется на полчаса.</p>
        {sent&&<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} placeholder="6 цифр из письма"/>}
        <button disabled={busy} class="primary">{sent?'Войти':'Получить код на почту'}</button>
        {sent&&<button type="button" onClick={()=>send(false)}>Запросить заново</button>}
      </form>}
  </div>;
}
import {WordRequests} from './WordRequests.jsx';
import Students from './Students.jsx';
import Plans from './Plans.jsx';
import Partners from './Partners.jsx';
function Dashboard({fail,close}) {
  const [page,go]=useState(0),[q,search]=useState(''),[data,set]=useState(null),[tab,show]=useState(0),[reports,list]=useState([]);
  useEffect(()=>{
    let live=true;
    async function refresh(){
      if(document.hidden)return;
      try {
        const d=await api.get('/api/admin/accounts?page='+page+'&q='+encodeURIComponent(q));
        if(live)set(d);
      } catch(e){if(live)fail(e)}
    }
    const first=setTimeout(refresh,220), id=setInterval(refresh,30000);
    return ()=>{live=false;clearInterval(id);clearTimeout(first)};
  },[page,q]);
  function refreshReports(){api.get('/api/admin/reports').then(list,fail)}
  useEffect(()=>{if(tab===2)refreshReports()},[tab]);
  return <>
    <div class="desk-row"><strong>Онлайн {data?.online??'…'} · Всего {data?.total??'…'}</strong>
    <button onClick={close}>Заблокировать панель</button></div>
    <small>Онлайн учитывает открытые вкладки вошедших пользователей за две минуты. Обновление каждые 30 секунд.</small>
    <div class="desk-row">{['Аккаунты','Материалы','Замечания','Предложения слов','Ученики','Подписки','Репетиторы','Задания ЦТ','Качество словаря'].map((name,i)=><button aria-pressed={tab===i} onClick={()=>show(i)}>{name}</button>)}</div>
    {tab===0&&<>
      <input type="search" placeholder="Имя, почта, Telegram или ID" value={q} onInput={e=>{search(e.currentTarget.value);go(0)}}/>
      {data?.accounts.map(a=><div key={a.id} class="panel">
        <strong>{a.online&&<span style={{color:'var(--good)'}}>Онлайн · </span>}{a.name||'Без имени'} · № {a.id}</strong>
        <p>{a.email||'Без почты'} {a.verified?'✓':''} {a.google?' · Google':''} {a.telegram?' · Telegram '+(a.telegram_username||''):''}</p>
        <small>Регистрация {new Date(a.created_at).toLocaleDateString('ru')}</small>
      </div>)}
      {data&&!data.accounts.length&&<p>Никого не нашли</p>}
      <div class="desk-row"><button disabled={!page} onClick={()=>go(page-1)}>Назад</button>{page+1}<button disabled={!data?.more} onClick={()=>go(page+1)}>Дальше</button></div>
    </>}
    {tab===3&&<WordRequests fail={fail}/>}
    {tab===4&&<Students fail={fail}/>}
    {tab===5&&<Plans fail={fail}/>}
    {tab===6&&<Partners fail={fail}/>}
    {tab===8&&<Quality/>}
    {tab===7&&<ExamBank fail={fail}/>}
    {tab===1&&<Editor fail={fail}/>}
    {tab===2&&(!reports.length?<p>Нет открытых замечаний</p>:reports.map(r=><section class="panel" key={r.id}>
      <strong>{r.target}</strong>{r.word_key&&<p>{r.word_key} · {r.field}</p>}<p>{r.message}</p>
      {/^(tip|folder) #\d+ · /.test(r.target)&&<button onClick={()=>api.post('/api/admin/community/hide',{report:r.id}).then(refreshReports,fail)}>Снять с публикации</button>}
      {['fixed','rejected'].map(d=><button onClick={()=>api.post('/api/admin/reports',{id:r.id,decision:d}).then(refreshReports,fail)}>{d==='fixed'?'Исправлено':'Отклонить'}</button>)}
    </section>))}
  </>;
}
