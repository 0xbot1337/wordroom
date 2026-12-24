import {useEffect,useRef,useState} from 'preact/hooks';
import {api} from '../lib/api.js';
import {getSearch} from '../lib/data.js';
import {scanWords} from '../lib/scan-words.js';
import {Button} from './Button.jsx';

export function SuggestWords({pages,word}) {
  const [list,set]=useState(null), [picked,choose]=useState([]),[status,tell]=useState(''),[busy,wait]=useState(false);
  const control=useRef();
  useEffect(()=>()=>control.current?.abort(),[]);
  async function find(){
    if(word){set([word]);choose([word]);return}
    const c=control.current=new AbortController();
    wait(true);tell('Сверяем со словарём на устройстве…');
    try{
      const keys=await scanWords(pages,(await getSearch()).byLemma,c.signal);
      if(!c.signal.aborted){set(keys);tell(keys.length?'':'Все подходящие слова уже есть в словаре.')}
    }catch{tell('Словарь не загрузился. Повтори попытку при подключении к сети.')}
    finally{wait(false)}
  }
  async function send(){
    wait(true);
    try{
      const {accepted}=await api.post('/api/word-suggestions/anonymous',{words:[...picked].sort()},{anonymous:true});
      tell(accepted?'Отправлено на проверку · '+accepted:'Уже в словаре или рассмотрено.');
      set(word?null:list.filter(x=>!picked.includes(x)));choose([]);
    }catch{tell('Не удалось отправить. Проверь соединение и попробуй позже.')}
    finally{wait(false)}
  }
  return <div data-no-gloss="">
    {!list?.length?<Button type="button" size="s" variant="secondary" disabled={busy} onClick={find}>{word?'Предложить редакторам':'Найти слова вне словаря'}</Button>:<>
      <p>На проверку уйдут только выбранные написания без привязки к профилю. Не отправляй имена и личные данные.</p>
      <div class="desk-row">{list.slice(0,30).map(key=><label key={key} lang="en"><input type="checkbox" disabled={busy} checked={picked.includes(key)} onChange={()=>choose(picked.includes(key)?picked.filter(x=>x!==key):[...picked,key])}/> {key} </label>)}</div>
      <Button type="button" size="s" disabled={!picked.length||busy} onClick={send}>Отправить анонимно · {picked.length}</Button>
      {list.length>30&&<Button type="button" size="s" variant="ghost" disabled={busy} onClick={()=>{set(list.slice(30));choose([])}}>Следующие слова</Button>}
      <Button type="button" size="s" variant="ghost" disabled={busy} onClick={()=>{set(null);choose([]);tell('')}}>Закрыть</Button>
    </>}
    {status&&<p role="status">{status}</p>}
  </div>
}
