import fs from 'node:fs';
const core=fs.readFileSync('src/de-core.txt','utf8').trim().split(/\r?\n/).map(line=>{
 const [name,p,ru,en,de,ex,exRu,exEn,pl]=line.split('|');
 const art=p==='noun'?name.split(' ')[0]:undefined;
 return {w:art?name.slice(4):name,p,art,ru,en,de,ex,exRu,exEn,pl};
});
const data=JSON.parse(fs.readFileSync('cache/german-all.json'));
const phrases=[];
let band;
for(const line of fs.readFileSync('src/de-phrases.txt','utf8').trim().split(/\r?\n/)){
 if(/^[ABC][12]$/.test(line)){band=line;continue}
 const [w,ru,en,ex]=line.split('|');
 phrases.push({w,ru,en,ex,de:'Wendung',p:'phrase',level:band});
}
for(const line of fs.readFileSync('src/de-everyday.txt','utf8').trim().split(/\r?\n/)){
 if(/^[ABC][12]$/.test(line)){band=line;continue}
 const [name,ru,en,de,ex,pl]=line.split('|');
 phrases.push({w:name.slice(4),art:name.slice(0,3),ru,en,de,ex,pl,p:'noun',level:band});
}
const everyday={
 A1:'Entschuldigung telefonieren studieren Bibliothek Wochenende Familienname Nachname Handynummer Vorname Geburtsort Deutsch Englisch Deutschland Österreich Schweiz Mittagessen Getränke Getränk Papier Adresse Foto Reise reisen Hotel Flughafen Flughafenbus Bahnhof Busfahrkarte Krankenhaus Supermarkt Restaurant Fahrrad fahren Bäckerei Abendbrot Stuhl Gesundheit Musik Eltern Salat Suppe Kuchen Mittag Freitag Samstag Sonntag Urlaub Tasche Brot Apfel Wasser Milch Kaffee Tee Tisch Fenster Stuhl Tür Haus Schlafzimmer Bett Zimmer Fahrrad Auto Arzt Arbeit Bus Zug Zugticket Mutter Schwester Familie Vater Straße Geld Bahnhof Schule Buch Stunde Uhr Minute Freund Kind Mann Frau Tag Nacht Katze Hund Baum essen schlafen lernen gehen sehen fahren fragen verstehen kaufen wohnen lesen sprechen machen arbeiten schreiben hören trinken klein groß warm kalt schön gut heute morgen gestern Montag Dienstag Mittwoch Donnerstag Freitag Samstag Sonntag Januar Februar März April Mai Juni Juli August September Oktober November Dezember Frühstück Abendessen Mittagessen Supermarkt Banane Orange Kartoffel Butter Tomate Käse Salat Gemüse Reis Zwiebel Fisch Hähnchen Schokolade Salz Pfeffer Küche Bad Wohnzimmer Badezimmer Hausaufgabe Handynummer Postleitzahl',
 A2:'Zahnarzt Apotheke Eintrittskarte Einladung Rechnung Ausflug Flughafen Fahrkarte Verspätung Fahrplan Kühlschrank Miete Bäckerei Krankenhaus Übernachtung Gemüsemarkt Haltestelle Reisepass Geburtstag Geburtsdatum Geburtsort Nachname Vorname Lieblingsfarbe Lieblingsessen Stadtzentrum Waschmaschine Mittagspause Kopfschmerzen regnen einkaufen aufstehen anrufen vereinbaren erst geradeaus rechts links umsteigen aufräumen pünktlich',
 B1:'Aufenthaltserlaubnis Krankenschein Bewerbung Vorstellungsgespräch Lebenslauf Erfahrung Versicherung Ausbildung Rücksicht Entscheidung Verkehrsmittel Nachteil Vorteil Arbeitsvertrag Ermäßigung Mietvertrag begründen erklären zustimmen',
 B2:'Nachhaltigkeit Herausforderung Voraussetzung Datenschutz Öffentlichkeit Verantwortung berücksichtigen Umsatz Arbeitslosigkeit Gleichberechtigung Fachkräftemangel Klimawandel Umweltschutz Pressefreiheit',
 C1:'Zugeständnis Einwand Diskrepanz schlüssig nachvollziehbar Stellungnahme differenziert befürworten Verhältnismäßigkeit',
 C2:'Ambivalenz Prämisse paradigmatisch hinfällig obsolet einschlägig Widersprüchlichkeit'
};
const overrides=new Map(Object.entries(everyday).flatMap(([l,ws])=>ws.split(' ').map(w=>[w,l])));
const corrections={
 'fahren:verb':['ехать, ездить','to travel by vehicle','sich mit einem Fahrzeug fortbewegen','Wir fahren morgen nach Berlin.'],
 'sehen:verb':['видеть','to see','mit den Augen wahrnehmen','Von hier sehen wir den See.'],
 'können:verb':['мочь, уметь','can, to be able to','die Fähigkeit zu etwas haben','Wir können schwimmen.'],
 'nach:prep':['в, к, после','to, after','bezeichnet ein Ziel oder einen späteren Zeitpunkt','Nach dem Essen fahren wir nach Köln.'],
 'Gut:noun':['имущество, поместье','property, estate','Besitz oder landwirtschaftlicher Betrieb','Das Gut gehört meiner Familie.'],
 'wissen:verb':['знать','to know a fact','Kenntnis von etwas haben','Ich weiß die Antwort.'],
 'fragen:verb':['спрашивать','to ask','eine Frage stellen','Darf ich dich etwas fragen?'],
 'zu:adv':['слишком','too','mehr als nötig','Der Tee ist zu heiß.']
};
const tidy=x=>x.replaceAll('́','').trim();
const compare=x=>tidy(x).toLowerCase().replaceAll('ё','е');
let checked=0,reordered=0;
const ordered=data.filter(a=>a.r!==999999||a.ex&&a.w.length<=(a.check?19:13)||overrides.has(a.w));

const levels=['A1','A2','B1','B2','C1','C2'];
const out='../web/src/views/german/data';
fs.mkdirSync(out,{recursive:true});
const rows=new Map();
for(const a of [...core,...phrases,...ordered]){
 const {r,check,...word}=a;
 if(r!==undefined){
  word.ru=tidy(a.ru);
  if(check?.length){
   checked++;
   const senses=word.ru.split(/[,;] /);
   const i=senses.findIndex(s=>check.some(t=>compare(t)===compare(s)));
   if(i>0&&senses.every(s=>!/[()]/.test(s))){senses.unshift(...senses.splice(i,1));word.ru=senses.join('; ');reordered++}
  }
 }
 if(r!==undefined&&/^(Ich|Aber|Haben|Hast|Sein|Los|Soll|Einer|Aus|Weiß|Würde|Nichts)$/.test(a.w))continue;
 const id=a.w+':'+a.p;
 if(!a.ru||!a.de||!a.en)throw Error(id);
 if(rows.has(id))continue;
 if(corrections[id]){
   [word.ru,word.en,word.de,word.ex]=corrections[id];delete word.exEn;delete word.exRu;
 }
 const score=rows.size-phrases.length+(a.w.length>11?1100:0)+(a.w.length>8?220:0);
 const estimate=levels[[970,2260,4700,8600,15100,Infinity].findIndex(x=>score<x)];
 const level=word.level||(r===undefined?'A1':overrides.get(a.w))||(r===999999&&a.w.length<=8&&check?.length?'C1':estimate);
 rows.set(id,{...word,id,level});
}
console.log({checked,reordered,total:rows.size});
for(const level of levels){
 const list=[...rows.values()].filter(x=>x.level===level);
 console.log(level,list.length,list.filter(x=>x.ex).length);
 fs.writeFileSync(out+'/'+level+'.json','[\n'+list.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n');
}
