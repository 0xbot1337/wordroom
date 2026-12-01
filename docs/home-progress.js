(() => {
  'use strict';
  const index=window.WORDROOM_HOME_INDEX;
  const keys={words:'wordroom-progress-v1',phrasal:'wordroom-phrasal-progress-v1',images:'wordroom-image-progress-v1'};
  const choices=[10,20,30,40,50,100];
  const normalize=value=>String(value).normalize('NFC').trim().toLowerCase().replaceAll('ё','е').replace(/[’‘]/g,"'").replace(/\s+/g,' ');
  const dateKey=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
  const sets=Object.fromEntries(Object.entries(index.rows).map(([name,rows])=>[name,rows.map(row=>({id:row[0],level:index.strings[row[1]],groups:row[2].map(i=>index.strings[i]),tags:row[3].map(i=>index.strings[i])}))]));
  const cache=new Map();
  const read=raw=>{try{const value=JSON.parse(raw);return value&&typeof value==='object'?value:{};}catch{return {};}};
  function scopeFor(name,value){
    if(value==='custom')return value;
    if(name==='words')return value==='bridge'?'B1':['A1','A2'].includes(value)?'A1-A2':Object.hasOwn(index.scopes.words,value)?value:'A1-A2';
    return Object.hasOwn(index.scopes[name],value)?value:'all';
  }
  function summarize(name,data,today){
    const records=data.cards||{},details=data.details||{};
    const scope=scopeFor(name,data.level),limit=choices.includes(Number(data.limit))?Number(data.limit):10;
    const tag=data.dailyTag?normalize(data.dailyTag):'';
    const custom=Array.isArray(data.custom)?data.custom:[];
    const result={total:sets[name].length+custom.length,known:0,due:0,fresh:0,level:scope,limit,dailyTag:data.dailyTag||'',favorite:0,difficult:0};
    let newCount=0,introduced=0;
    for(const item of [...sets[name],...custom]){
      const record=records[item.id],detail=details[item.id];
      const status=record?.status??(record?.mastered?'known':!record?'new':record.stage<0?'learning':'review');
      if(status==='known')result.known++;
      if(detail?.favorite)result.favorite++;
      if(record?.mistakes>0)result.difficult++;
      const matches=scope==='all'||scope==='custom'&&item.custom||(name==='words'?scope==='A1-A2'?['A1','A2'].includes(item.level):item.level===scope:name==='images'&&scope.startsWith('category:')?item.tags?.includes(scope.slice(9)):item.groups?.includes(scope));
      if(!matches||tag&&![...(item.tags||[]),item.topic,...(detail?.tags||[])].some(t=>t&&normalize(t)===tag))continue;
      if(record?.first===today&&record.introduced)introduced++;
      if(status==='known'||status==='paused')continue;
      if(status==='new')newCount++;
      else if(record?.due&&record.due<=today)result.due++;
    }
    result.fresh=Math.min(newCount,Math.max(0,limit-introduced));
    return result;
  }
  function summary(overrides={}){
    const today=dateKey(),result={};
    for(const name of Object.keys(keys)){
      if(overrides[name]){result[name]=summarize(name,overrides[name],today);continue;}
      let raw=null;try{raw=localStorage.getItem(keys[name]);}catch{}
      const previous=cache.get(name);
      if(previous?.raw===raw&&previous.today===today)result[name]=previous.value;
      else {const value=summarize(name,read(raw),today);cache.set(name,{raw,today,value});result[name]=value;}
    }
    return result;
  }
  function configureDaily(name,values){
    if(!keys[name])return;
    let raw=null;try{raw=localStorage.getItem(keys[name]);}catch{}
    const data={cards:{},details:{},custom:[],...read(raw)};
    if(choices.includes(Number(values.limit)))data.limit=Number(values.limit);
    if(values.level)data.level=scopeFor(name,values.level);
    if(typeof values.dailyTag==='string')data.dailyTag=values.dailyTag;
    try{localStorage.setItem(keys[name],JSON.stringify(data));}catch{}
    window.dispatchEvent(new CustomEvent('wordroom:progress'));
  }
  window.WORDROOM_HOME_PROGRESS={summary,scopes:name=>index.scopes[name],configureDaily};
  window.WORDROOM_STUDY=window.WORDROOM_HOME_PROGRESS;
})();
