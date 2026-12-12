import { getColloc, getPhrasal } from '../lib/data.js';
import { wrapWords } from './gloss-dom.js';
import { lemmaCandidates } from '../lib/glossary.js';

let pending;
export function phraseIndex(colloc, phrasal) {
  const index = new Map();
  const add = (en, ru, id, c) => {
    const key = en.trim().toLowerCase().replaceAll('’', "'");
    if (!key.includes(' ')) return;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push({ en, ru, id, c });
  };
  for (const p of phrasal?.entries ?? []) add(p.en, p.ru, p.id, 'phrasal');
  for (const [id,en,ru] of colloc?.rows ?? []) add(en,ru,id,'colloc');
  return index;
}

export function matchPhrase(index, words, at) {
  const attempts = [];
  for (let i = Math.max(0,at-6); i <= at; i++) {
    for (let j = Math.max(at, i+1); j < Math.min(words.length,i+7); j++) {
      const part = words.slice(i,j+1);
      if (part.includes(null)) break;
      const [first,...rest] = part;
      const variants = [first, ...lemmaCandidates(first)];
      for (const v of variants) {
        const key = [v,...rest].join(' ');
        const rows = index.get(key);
        if (rows) attempts.push({ rows, i, j, score: (j-i)*2 + Number(v===first) });
        if (rest.length === 2 && /^(it|him|her|them|us|me|you)$/.test(rest[0])) {
          const split = index.get(v+' '+rest[1])?.filter(r=>r.c==='phrasal');
          if (split?.length) attempts.push({rows:split,i,j,score:1,split:true});
        }
      }
    }
  }
  return attempts.sort((a,b)=>b.score-a.score)[0];
}

export async function phraseAt(anchor) {
  const root = anchor.closest('[data-phrase-context]') ?? anchor.closest('[data-gloss]');
  if (root?.hasAttribute('data-phrase-context')) root.querySelectorAll('[data-gloss]').forEach(wrapWords);
  if (!root || root.querySelectorAll('.gw').length < 2) return null;
  pending ??= Promise.all([getColloc(), getPhrasal()]).then(a=>phraseIndex(...a)).catch(()=>{ pending=null; return null; });
  const index = await pending;
  if (!index || !anchor.isConnected) return null;
  const spans = [...root.querySelectorAll('.gw')];
  const at = spans.indexOf(anchor);
  if (at < 0) return null;
  const words = [], nodes = [];
  let pivot;
  for (let i=Math.max(0,at-6); i<=Math.min(at+6,spans.length-1); i++) {
    if (nodes.length) {
      const range = document.createRange();
      range.setStartAfter(spans[i-1]);
      range.setEndBefore(spans[i]);
      const gap = range.toString();
      if (!/^\s+$/.test(gap)) {
        words.push(/^\s+a\s+$/i.test(gap) ? 'a' : null);
        nodes.push(null);
      }
    }
    if (i===at) pivot=words.length;
    words.push(spans[i].textContent.toLowerCase().replaceAll('’', "'"));
    nodes.push(spans[i]);
  }
  const hit = matchPhrase(index, words, pivot);
  if (!hit || (hit.split && pivot === hit.i+1)) return null;
  return { rows: hit.rows, nodes: nodes.slice(hit.i,hit.j+1).filter((el,k)=>el && !(hit.split && k===1)) };
}
