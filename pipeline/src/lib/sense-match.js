// Request definitions are truncated at 160 characters by enrich-requests.js.
// A moved definition may match a new index. Never fall back to position alone.
export const requestSenses=Symbol('request senses');
const normalized=s=>String(s??'').normalize('NFC').replace(/\s+/g,' ').trim().toLowerCase();
function matches(original,current){
  if(original.pos && current.pos && original.pos!==current.pos)return false;
  const a=normalized(original.def),b=normalized(current.def);
  if(!a)return !b && normalized(original.ru)===normalized(current.ru);
  return a===b || (a.endsWith('…') && a.length>=145 && b.startsWith(a.slice(0,-1).trimEnd()));
}
export function alignedIndex(sense,requested){
  const candidates=requested.map((s,i)=>matches(s,sense)?i:-1).filter(i=>i>=0);
  if(candidates.length===1)return candidates[0];
  const exactDefinition=candidates.filter(i=>requested[i].def===sense.def);
  if(exactDefinition.length===1)return exactDefinition[0];
  const example=normalized(sense.ex?.[0]?.en);
  if(!example)return -1;
  const exact=candidates.filter(i=>normalized(requested[i].ex)===example);
  return exact.length===1?exact[0]:-1;
}
