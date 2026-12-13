import fs from 'node:fs';
const core=fs.readFileSync('src/de-core.txt','utf8').trim().split(/\r?\n/).map(line=>{
 const [name,p,ru,en,de,ex,exRu,exEn,pl]=line.split('|');
 const art=p==='noun'?name.split(' ')[0]:undefined;
 return {w:art?name.slice(4):name,p,art,ru,en,de,ex,exRu,exEn,pl};
});
const data=JSON.parse(fs.readFileSync('cache/german.json'));
const levels=['A1','A2','B1','B2','C1','C2'];
const out='../web/src/views/german/data';
fs.mkdirSync(out,{recursive:true});
const rows=new Map();
for(const a of [...core,...data]){
 const {r,...word}=a;
 if(r!==undefined&&/^(Ich|Aber|Haben|Hast|Sein|Los|Soll|Einer|Aus|Weiß|Würde|Nichts)$/.test(a.w))continue;
 const id=a.w+':'+a.p;
 if(!a.ru||!a.de||!a.en)throw Error(id);
 if(rows.has(id))continue;
 const level=levels[[800,2000,4200,7500,11000,Infinity].findIndex(x=>rows.size<x)];
 rows.set(id,{...word,id,level});
}
for(const level of levels){
 const list=[...rows.values()].filter(x=>x.level===level);
 console.log(level,list.length,list.filter(x=>x.ex).length);
 fs.writeFileSync(out+'/'+level+'.json','[\n'+list.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n');
}
