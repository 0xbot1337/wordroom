export const levels=['A1','A2','B1','B2','C1','C2'];
const parts=import.meta.glob('./data/*.json',{import:'default'});
let lex;
export function loadWords(){
 return lex??=Promise.all(levels.map(l=>parts['./data/'+l+'.json']())).then(a=>a.flat()).catch(e=>{lex=null;throw e});
}
export const label=w=>[w.art,w.w].filter(Boolean).join(' ');
export const norm=s=>s.toLowerCase().trim().replace(/ё/g,'е');
export function shuffle(items){
 const a=items.slice();
 for(let i=a.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [a[i],a[j]]=[a[j],a[i]];
 }
 return a;
}
