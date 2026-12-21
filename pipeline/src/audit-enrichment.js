// Read-only audit. Run from the repository root with node pipeline/src/audit-enrichment.js.
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {editEnrichment,checkResult} from './lib/agent.js';
import {alignedIndex} from './lib/sense-match.js';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const base=new URL('../agent-data/',import.meta.url);
const data=new URL('../../web/public/data/',import.meta.url);
const reviewed=read(new URL('../reviewed-examples.json',import.meta.url));
const approved=new Map(reviewed.map(r=>[JSON.stringify([r.id,r.def,r.old]),r]));
const manifest=read(new URL('manifest.json',data));
const details={};
for(const file of Object.values(manifest.files.details).flat()) Object.assign(details,read(new URL(file,data)));
const stats={reviewed:0,corrected:0,validationErrors:0,requests:0,results:0,words:0,senses:0,paired:0,ambiguous:0,missing:0,exampleChanged:0,review:0,skips:0};
const issues=[];
for(const name of readdirSync(new URL('requests/',base)).filter(f=>/^enrich-\d+\.json$/.test(f)).sort()){
  stats.requests++;
  const path=new URL('results/'+name,base);
  if(!existsSync(path))continue;
  let result;
  try {result=read(path)}catch{issues.push([name,'','invalid JSON']);continue}
  stats.results++;
  const request=read(new URL('requests/'+name,base));
  const errors=checkResult(result,request);
  stats.validationErrors+=errors.length;
  for(const error of errors)issues.push([name,'',error]);
  if(!Array.isArray(result?.items))continue;
  const items=new Map(result.items.map(item=>[item.key,item]));
  for(const req of request.items){
    const raw=items.get(req.key),row=editEnrichment(raw,req);
    if(row!==raw && JSON.stringify(row)!==JSON.stringify(raw))stats.corrected++;
    const flag=(kind,i)=>issues.push([name,req.key,kind,i]);
    if(!row){flag('missing result');continue}
    if(row.skip){stats.skips++;continue}
    stats.words++;
    if(row.senses?.length!==req.senses.length)flag('length mismatch');
    for(const [i,s] of req.senses.entries()){
      stats.senses++;
      const a=row.senses?.[i];
      if(!a?.ru||!a.ex||!a.exRu){stats.missing++;flag('incomplete',i);continue}
      stats.paired++;
      if(s.ex && a.ex!==s.ex){
        stats.exampleChanged++;
        const reviewedPair=approved.get(JSON.stringify([req.key,s.def,s.ex]));
        if(!reviewedPair)flag('compare source example',i);
        else if(details[req.key]?.senses?.some(x=>alignedIndex(x,req.senses)===i && x.ru===reviewedPair.ru && x.ex?.some(e=>e.en===reviewedPair.ex&&e.ru===reviewedPair.exRu)))stats.reviewed++;
        else flag('reviewed pair absent in built dictionary',i);
      }
      if(s.def && !details[req.key]?.senses?.some(x=>alignedIndex(x,req.senses)===i)){stats.ambiguous++;flag('check sense alignment',i)}
    }
    const syn=new Set((row.synonyms||[]).map(x=>x.en.toLowerCase()));
    for(const w of row.antonyms||[])if(syn.has(w.en.toLowerCase()))flag('synonym and antonym: '+w.en);
  }
}
stats.review=issues.length;
console.log(JSON.stringify({stats,issues},null,2));