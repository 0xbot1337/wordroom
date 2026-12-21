// Only material text is editable. IDs, file paths, metadata and executable content never pass through this layer.
import {appendApproved,loadAdditions} from './additions.js';
import {signal} from '@preact/signals';
const version=signal(0);
export const welcome={
  title:'Wordroom — тихая комната для английских слов',
  text:'Каждый день учишь несколько новых слов своего уровня и повторяешь старые как раз тогда, когда начинаешь их забывать.'
};
const fields=new Set('en ru def ex exRu example exampleRu title subtitle summary text q question prompt options answers instruction instructions note explain explanation items rows headers caption hint label body paragraphs choices lines points heading intro description rule tip translation sentence distractors'.split(' '));
let edits=new Map();
export let contentReady=Promise.resolve();
export function setContent(list) {
  const next=new Map();
  for (const {scope,original,replacement} of list) {
    if (!next.has(scope)) next.set(scope,new Map());
    next.get(scope).set(original,replacement);
  }
  edits=next;
  version.value++;
}
export function startContent() {
  try { setContent(JSON.parse(localStorage.getItem('wr-materials') || '[]')) } catch {}
  contentReady=Promise.all([loadAdditions(),(async()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),1800);
    try {
      const r=await fetch('/api/content',{signal:controller.signal,credentials:'omit'});
      if (!r.ok) return;
      const list=await r.json();
      if (!Array.isArray(list)) return;
      setContent(list);
      localStorage.setItem('wr-materials',JSON.stringify(list));
    } catch { /* offline: keep previous public corrections */ }
    finally {clearTimeout(timer)}
  })()]);
}
export function visitText(obj,fn,field='') {
  if (!obj || typeof obj!=='object') return;
  for (const [k,v] of Object.entries(obj)) {
    const name=Array.isArray(obj)?field:k;
    if (typeof v==='string' && fields.has(name) && v.trim()) obj[k]=fn(v,name);
    else if (typeof v==='object') visitText(v,fn,name);
  }
}
export function material(scope,obj) {
  void version.value;
  const map=edits.get(scope);
  if (!map) return obj;
  const copy=structuredClone(obj);
  visitText(copy,t=>map.get(t)??t);
  return copy;
}
export function applyContent(path,d) {
  appendApproved(path,d);
  if (!edits.size) return;
  function change(scope,obj) {
    const map=edits.get(scope);
    if (map) visitText(obj,t=>map.get(t)??t);
  }
  if (/^lessons\/index\./.test(path)) {
    for (const row of [...d.grammar,...d.speaking]) change('lesson:'+row.id,row);
  } else if (path.startsWith('lessons/')) change('lesson:'+d.id,d);
  else if (/^(search|colloc)\./.test(path)) {
    const indices=d.fields.map((key,i)=>fields.has(key)?i:-1).filter(i=>i>=0);
    for(const row of d.rows) {
      const map=edits.get('word:'+row[0]);
      if(map) for(const i of indices) row[i]=map.get(row[i])??row[i];
    }
  } else if (/^(levels\/|images\.|phrasal\.|placement\.)/.test(path)) {
    for (const r of d.words||d.entries||[...d.items,...(d.colloc||[]),...(d.phrasal||[])]) {
      change('word:'+r.id,r);
      if (d.lexicon?.[r.id]) change('word:'+r.id,d.lexicon[r.id]);
    }
  } else if (path.startsWith('details/')) {
    for(const [id,obj] of Object.entries(d)) change('word:'+id,obj);
  } else if (path.startsWith('gloss.')) {
    for(const id of Object.keys(d)) d[id]=edits.get('word:'+id)?.get(d[id])??d[id];
  }
}
