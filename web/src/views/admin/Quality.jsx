import { useState } from 'preact/hooks';
import { getLevel, getPhrasal, getColloc, getManifest, fetchData } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';

export function gaps(rows) {
  const issues = [], seen = new Map();
  for (const w of rows) {
    const reasons = [];
    if (!w.ru?.trim()) reasons.push('перевод');
    if (!w.ex?.trim()) reasons.push('пример');
    else if (!w.exRu?.trim()) reasons.push('перевод примера');
    if (!/^[ABC][12]$/.test(w.level)) reasons.push('уровень');
    if (w.senses && !w.senses.some(s=>s.def?.trim())) reasons.push('определение');
    const key = w.en?.trim().toLowerCase();
    if (seen.has(key)) reasons.push('возможный повтор');
    seen.set(key, w.id);
    if (reasons.length) issues.push({ ...w, reasons });
  }
  return issues;
}

async function audit(source) {
  if (source==='colloc') {
    const {fields,rows} = await getColloc({dictionary:true});
    return rows.map(row=>Object.fromEntries(fields.map((f,i)=>[f,row[i]])));
  }
  if (source==='phrasal') return (await getPhrasal()).entries.map(w=>({...w,ex:w.example,exRu:w.exampleRu}));
  const {words} = await getLevel(source,{dictionary:true});
  const files = (await getManifest()).files.details[source];
  const result = [];
  const details = new Map();
  for (const file of files) {
    for (const [id,d] of Object.entries(await fetchData(file))) details.set(id,d);
  }
  for (const w of words) {
      const d = details.get(w.id);
      const ex = d?.examples?.find(x=>x.en && x.ru) ?? d?.examples?.[0];
      result.push({...w,ex:w.ex||ex?.en,exRu:w.exRu||(w.ex && w.ex!==ex?.en ? '' : ex?.ru),senses:d?.senses??[]});
  }
  return result;
}

function Batch({source}) {
  const [filter,select] = useState('');
  const [limit,more] = useState(30);
  const {data,error,loading,reload} = useAsync(async ()=>{
    const rows = await audit(source);
    return {total:rows.length,issues:gaps(rows)};
  },[source]);
  if(error) return <button onClick={reload}>Не удалось проверить. Повторить</button>;
  if(loading || !data) return <p role="status">Проверяем материалы…</p>;
  const list = data.issues.filter(w=>!filter||w.reasons.includes(filter));
  const types = [...new Set(data.issues.flatMap(w=>w.reasons))];
  return <>
    <p>Проверено {data.total} · требуют внимания {data.issues.length}</p>
    <select aria-label="Что проверить" value={filter} onChange={e=>{select(e.currentTarget.value);more(30);}}>
      <option value="">Все замечания</option>
      {types.map(k=><option key={k} value={k}>{k} · {data.issues.filter(w=>w.reasons.includes(k)).length}</option>)}
    </select>
    {list.slice(0,limit).map(w=><p key={w.id}><strong>{w.en}</strong> · {w.ru} · {w.reasons.join(', ')} <small>{w.id}</small></p>)}
    {limit<list.length && <button onClick={()=>more(limit+30)}>Ещё 30</button>}
  </>;
}

export default function Quality() {
  const [source,pick] = useState('');
  return <section class="panel">
    <h2>Качество словаря</h2>
    <p>Выбери раздел для загрузки. Проверяем заполнение полей и совпадения написания внутри раздела. Разные значения могут совпадать по написанию.</p>
    <select aria-label="Раздел словаря" value={source} onChange={e=>pick(e.currentTarget.value)}>
      <option value="">Выбрать раздел</option>
      {['A1','A2','B1','B2','C1','C2'].map(k=><option key={k}>{k}</option>)}
      <option value="phrasal">Фразовые глаголы</option><option value="colloc">Коллокации</option>
    </select>
    {source && <Batch key={source} source={source}/>}
  </section>;
}
