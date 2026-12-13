import {useEffect,useState} from 'preact/hooks';
import {settings} from '../lib/store.js';
let index;
export function Parallel({word}){
 const enabled=settings.value.trilingual;
 const [matches,set]=useState([]);
 useEffect(()=>{
  if(!enabled)return;
  let live=true;
  set([]);
  import('../views/german/lex.js').then(async({loadWords,label,norm})=>{
   const words=await loadWords();
   if(!live)return;
   if(!index){
    index=new Map();
    for(const w of words)for(const en of new Set(w.en.split(/[,;]/).map(t=>norm(t).replace(/^to /,'')))){
     if(!index.has(en))index.set(en,[]);
     index.get(en).push({...w,name:label(w)});
    }
   }
   set(index.get(norm(word))?.slice(0,3)||[]);
  }).catch(()=>{});
  return ()=>{live=false};
 },[word,enabled]);
 if(!enabled||!matches.length)return null;
 return <aside class="parallel-de"><b>Deutsch · возможные значения</b>{matches.map(w=><p key={w.id}><strong lang="de">{w.name}</strong> · {w.ru}<br/><span lang="de">{w.de}</span></p>)}</aside>
}
