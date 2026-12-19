import {useEffect,useState} from 'preact/hooks';
import {Heart} from 'lucide-preact';
import {api} from '../lib/api.js';
import {user} from '../lib/store.js';
import Report from '../components/Report.jsx';
import {ConfirmDialog} from '../components/Dialog.jsx';
import './community.css';

export function useTips(word){
 const viewer=user.value?.id;
 const resource=word+'|'+(viewer??'');
 const [data,set]=useState(null),[version,reload]=useState(0);
 useEffect(()=>{
  if(!word)return;
  let live=true;
  api.get('/api/community/tips?word='+encodeURIComponent(word)).then(rows=>{
   if(live)set({resource,rows:Array.isArray(rows)?rows:[]});
  },()=>{if(live)set({resource,rows:[],error:true})});
  return ()=>{live=false};
 },[resource,version]);
 return {word,viewer,refresh:()=>reload(v=>v+1),...(data?.resource===resource?data:{rows:[]})};
}
export function Tips({tips,field,text,label}){
 const {word,viewer,rows,refresh}=tips;
 const [expanded,expand]=useState(false),[confirm,ask]=useState(false);
 const [busy,wait]=useState(false),[error,fail]=useState('');
 const values=rows.filter(t=>t.field===field);
 const mine=values.find(t=>t.mine);
 const body=text.trim();
 const best=values.filter(t=>!t.mine&&t.rank<=5);
 const others=values.filter(t=>!t.mine);
 const visible=expanded?others:body?[]:best.slice(0,1);
 async function send(path,payload){
  wait(true);fail('');
  try{await api.post('/api/community/'+path,payload);refresh()}
  catch(e){fail(e.status===429?'Слишком часто. Попробуй через минуту.':'Не удалось сохранить. Проверь подключение и вход в профиль.')}
  finally{wait(false)}
 }
 return <div class="community">
 {visible.map(t=><div key={t.id} class="comm-tip">
  <small>{t.rank<=5?'Подсказка учеников · № '+t.rank:'Новая подсказка'}</small>
  <p>{t.body}</p>
  <div class="row">
   <button type="button" class="comm-pill" disabled={busy||!viewer} aria-pressed={t.liked}
    aria-label={t.liked?'Убрать лайк':'Поставить лайк'} onClick={()=>send('vote',{tip:t.id,liked:!t.liked})}>
    <Heart size={16} fill={t.liked?'currentColor':'none'}/> {t.likes}</button>
   {viewer?<Report target={'tip #'+t.id+' · '+t.body}/>:<a href="#/account">Войти, чтобы оценить</a>}
  </div>
 </div>)}
 <div class="row">
 {others.length>(body?0:1)&&<button type="button" class="comm-link" onClick={()=>expand(!expanded)}>{expanded?'Свернуть':'Лучшие и новые · '+others.length}</button>}
 {mine?.hidden&&<small role="status">Подсказка скрыта модератором. Твоя личная запись сохранена.</small>}
 {mine&&!mine.hidden&&<small>Опубликовано · {mine.likes} ♥</small>}
 {!mine?.hidden&&body&&body!==mine?.body&&(viewer?<button type="button" class="comm-link" disabled={busy} onClick={()=>ask(true)}>{mine?'Обновить публикацию':'Поделиться'}</button>:<a href="#/account">Войти и поделиться</a>)}
 {mine&&<button type="button" class="comm-link" disabled={busy} onClick={()=>send('tips',{word,field,body:null})}>Снять с публикации</button>}
 </div>
 {mine&&!mine.hidden&&mine.body!==body&&<details><summary>Что сейчас видят другие</summary><p>{mine.body}</p></details>}
 {error&&<p role="alert">{error}</p>}
 {confirm&&<ConfirmDialog open title={label+' · поделиться?'} text={'Все увидят этот текст без твоего имени. Убери личные данные. '+(mine?'Лайки будут сброшены. ':'')+'«'+body+'»'} confirmLabel="Опубликовать" onClose={()=>ask(false)} onConfirm={()=>{ask(false);send('tips',{word,field,body})}}/>}
 </div>
}
