import { useMemo, useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { isDue } from '../lib/srs.js';
import { dayKey, addDays, parseDay } from '../lib/date.js';
import { progress } from '../lib/store.js';

const collections = [
  ['Слова','library'], ['Фразы','phrasal'], ['С картинок','images'],
];
const date = (key,options)=>parseDay(key).toLocaleDateString('ru-RU',options);

export function ReviewWeek({today}) {
  const [offset,move]=useState(0);
  const items=progress.value;
  const {days,counts}=useMemo(()=>{
    const days=Array.from({length:7},(_,i)=>addDays(today,offset+i));
    const counts=collections.map(()=>days.map(()=>0));
    const end=parseDay(days[6]);
    for (const item of items.values()){
      if(!isDue(item,end))continue;
      const key=dayKey(new Date(item.card.due));
      const i=days.indexOf(key<today?today:key);
      if(i>=0)counts[item.c==='images'?2:['colloc','phrasal'].includes(item.c)?1:0][i]++;
    }
    return {days,counts};
  },[offset,today,items]);
  const dt=k=>date(k,{day:'numeric',month:'short'});
  return <details class="sd-fold">
    <summary>Ближайшие повторения</summary>
    <div class="sd-inset sd-week">
      <div class="row">
        <button aria-label="Предыдущая неделя" disabled={!offset} onClick={()=>move(offset-7)}><ChevronLeft/></button>
        <button title="Вернуться к текущей неделе" onClick={()=>move(0)}>{dt(days[0])} – {dt(days[6])}</button>
        <button aria-label="Следующая неделя" onClick={()=>move(offset+7)}><ChevronRight/></button>
      </div>
      <table>
        <thead><tr><th>Материал</th>{days.map(k=><th key={k}>{dt(k)}</th>)}</tr></thead>
        <tbody>{collections.map(([name,path],i)=><tr key={path}>
          <th scope="row"><a href={'#/'+path}>{name}</a></th>
          {counts[i].map((n,j)=><td key={j}>{n||'—'}</td>)}
        </tr>)}</tbody>
      </table>
      {counts.some(row=>row.some(Boolean)) ? <a href="#/review">Начать повторение</a> : <p>На эту неделю повторений пока нет.</p>}
    </div>
  </details>;
}
