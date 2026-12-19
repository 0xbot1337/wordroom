import {useEffect,useState} from 'preact/hooks';
import {Button} from '../../components/index.js';
export function GermanPack(){
 const [count,set]=useState(null), [busy,wait]=useState(false),[error,fail]=useState(false);
 const [voice,say]=useState(false);
 async function check(download=false){
  wait(true);fail(false);
  try{
   if(!('caches' in window)||!navigator.serviceWorker?.controller)throw Error();
   const urls=await (await fetch('./de-pack.json')).json();
   if(urls.length!==6)throw Error();
   if(download)await (await caches.open('wr-de')).addAll(urls);
   set((await Promise.all(urls.map(url=>caches.match(url)))).filter(r=>r?.ok).length);
  }catch{fail(true)}finally{wait(false)}
 }
 useEffect(()=>{
   check();const tts=window.speechSynthesis;
   const refresh=()=>say(!!tts?.getVoices().some(v=>v.lang.startsWith('de')&&v.localService===true));
   refresh();tts?.addEventListener?.('voiceschanged',refresh);
   return ()=>tts?.removeEventListener?.('voiceschanged',refresh);
 },[]);
 return <section class="set-section"><h2>Немецкий · материалы</h2>
 <p role="status">{error?'Не удалось проверить сохранение. Подключись к сети и переоткрой приложение.':count===6?'Все 6 уровней доступны на устройстве.':count===null?'Проверяем файлы…':'Сохранено уровней — '+count+' из 6. Для запуска словаря без сети нужны все шесть.'}</p>
 <p>{voice?'Есть локальный немецкий голос. Проверь воспроизведение перед поездкой.':'Локальный немецкий голос не найден. Без сети выбирай упражнения без звука.'}</p>
 <Button disabled={busy} onClick={()=>check(count!==6)}>{count===6?'Проверить ещё раз':'Скачать немецкий · около 7 МБ'}</Button></section>
}