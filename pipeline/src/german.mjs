// Run from pipeline after downloading the four files listed in GERMAN.md.
import fs from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
const words=new Map(), rank=new Map();
for(const [i,l] of fs.readFileSync('cache/de.txt','utf8').split('\n').entries()){
 const key=l.split(' ')[0].toLowerCase();if(!rank.has(key))rank.set(key,i);
}
const reject=/vulgar|offensive|obsolete|archaic|derogatory|rare|form-of|slur|бранн|устар|obszön|veraltet|abwertend/i;
const bad=/\b(sex|penis|vagina|porn|fuck|shit|nazi|hitler)|секс|член половой|полово[йе]|говн|хуй|ебать|бляд|scheiß|fick|arschloch/i;
const clean=t=>t?.replace(/\s+\([^()]*\)$/,'').trim();
for(const lang of ['ru','de','en']){
 const f=createInterface({input:fs.createReadStream('cache/de'+lang+'.gz').pipe(createGunzip()),crlfDelay:Infinity});
 for await(const line of f){
 const x=JSON.parse(line), {word:w,pos:p}=x;
 if(!['noun','verb','adj','adv','prep','pron','conj','intj','num','det','particle','phrase','proverb'].includes(p)||!/^[a-zäöüß-]{2,28}(?: [a-zäöüß-]+){0,6}$/i.test(w))continue;
 const k=w+':'+p;
 if(lang!=='ru'&&!words.has(k))continue;
 const s=x.senses?.find(s=>!s.form_of&&!s.alt_of&&s.glosses?.length&&!reject.test([...(s.tags||[]),...(s.raw_tags||[]),...(x.tags||[])].join(' '))&&!bad.test(s.glosses[0]));
 if(!s)continue;
 const g=clean(s.glosses.at(-1));
 if(!g||g.length>175||/[{}<>]|inflection of|plural of|form of|^Alternative /i.test(g)||bad.test(w+' '+g))continue;
 if(lang==='ru'&&!/[а-яё]/i.test(g))continue;
 const a=words.get(k)||{w,p,r:rank.get(w.toLowerCase())??999999};
 if(lang==='de'){
  const ru=x.translations?.filter(t=>t.lang_code==='ru'&&t.word).map(t=>t.word);
  if(ru?.length)a.check=ru.slice(0,8);
 }
 if(a[lang])continue;
 a[lang]=g;
 const tags=[...(x.tags||[]),...(s.tags||[])];
 if(p==='noun'){
 const gender=tags.find(t=>['masculine','feminine','neuter'].includes(t));
 if(gender)a.art={masculine:'der',feminine:'die',neuter:'das'}[gender];
 const plural=x.forms?.find(f=>f.tags?.includes('plural')&&f.tags.includes('nominative')&&/^[A-ZÄÖÜ][a-zäöüß-]+$/.test(f.form));
 if(plural)a.pl=plural.form;
 }
 const example=s.examples?.find(e=>!e.ref&&e.text?.length<130&&e.text.length>7&&!bad.test(e.text)&&!/[{}<>…]/.test(e.text)&&e.text.toLowerCase().includes(w.toLowerCase()));
 if(example&&(!a.ex||example.translation)){
 a.ex=example.text;
 a.exRu=lang==='ru'?example.translation:undefined;
 a.exEn=lang==='en'?example.translation:undefined;
 }
 a.ipa??=x.sounds?.find(i=>i.ipa)?.ipa;
 words.set(k,a);
 }
 console.log(lang,words.size);
}
const list=[...words.values()].filter(a=>a.de&&a.ru&&a.en&&(a.p!=='noun'||a.art)&&a.ru.length<=100).sort((a,b)=>a.r-b.r);
fs.writeFileSync('cache/german-all.json',JSON.stringify(list));
console.log(list.length,list.filter(a=>a.ex).length);
