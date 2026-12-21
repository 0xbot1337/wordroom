// Approved word requests supplement the static snapshots. Always append to
// preserve the chunk offsets of existing cards and links to previous progress.
let additions=new Map();
export function setAdditions(rows){
  if(!Array.isArray(rows))return;
  additions=new Map(rows.filter(w=>/^[ABC][12]:community-\d+$/.test(w?.id)&&w.level===w.id.slice(0,2)&&w.en&&w.ru&&w.details).map(w=>[w.id,w]));
}
export function addedDetails(id){return additions.get(id)?.details}
export async function loadAdditions(){
  const key='wr-published-words';
  try{setAdditions(JSON.parse(localStorage.getItem(key)||'[]'))}catch{}
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),1800);
  try{
    const res=await fetch('/api/word-additions',{credentials:'omit',signal:controller.signal});
    if(!res.ok)return;
    const rows=await res.json();
    if(!Array.isArray(rows))return;
    setAdditions(rows);
    localStorage.setItem(key,JSON.stringify(rows));
  }catch{/* use the last published set offline */}finally{clearTimeout(timer)}
}
export function appendApproved(path,data){
  if(!additions.size)return;
  if(path.startsWith('levels/')&&Array.isArray(data.words)){
    const level=data.level||path.split('/')[1].slice(0,2);
    const ids=new Set(data.words.map(w=>w.id));
    for(const {details,...row} of additions.values()){
      if(row.level!==level||ids.has(row.id))continue;
      data.words.push({...row,fine:level,lsrc:'community',exRu:details.examples?.[0]?.ru});
    }
  }else if(path.startsWith('search.')&&data.fields&&data.rows){
    const fields=data.fields,level=fields.indexOf('level'),ix=fields.indexOf('ix'),id=fields.indexOf('id');
    const counts={},ids=new Set();
    for(const r of data.rows){
      counts[r[level]]=Math.max(counts[r[level]]||0,Number(r[ix])+1);
      ids.add(r[id]);
    }
    for(const row of additions.values()){
      if(ids.has(row.id))continue;
      const item={...row,ix:counts[row.level]||0,lsrc:'community',fine:row.level};
      counts[row.level]=item.ix+1;
      data.rows.push(fields.map(f=>item[f]??null));
    }
  }
}
