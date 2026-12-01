(() => {
  'use strict';
  const intervals=[1,3,7,14,30];
  const day=(date=new Date())=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  function after(today,days){const date=new Date(today+'T12:00:00');date.setDate(date.getDate()+days);return day(date);}
  function eligible(record,today=day()){
    const status=record?.status??(record?.mastered?'known':record?'learning':'new');
    return !['new','known','paused'].includes(status)&&Boolean(record?.due&&record.due<=today)&&
      (!record.first||record.first<today)&&record.memory?.lastReview!==today;
  }
  function schedule(record,action,{today=day(),recall=false,hinted=false}={}){
    const previous=record?.memory?.version===1?record.memory:{version:1,successes:0,interval:1,lapses:0};
    if(action==='master')return {};
    if(action==='again')return {due:today,memory:{...previous,successes:0,interval:0,lapses:(previous.lapses||0)+1,lastReview:today,outcome:'again'}};
    if(action==='hard')return {due:after(today,1),memory:{...previous,successes:0,interval:1,lastReview:today,outcome:'tomorrow'}};
    if(action!=='correct')return {};
    if(!recall||hinted||!eligible(record,today))return {due:record?.due||after(today,1)};
    const successes=Math.max(0,Number(previous.successes)||0),interval=intervals[Math.min(successes,intervals.length-1)];
    return {due:after(today,interval),memory:{...previous,successes:successes+1,interval,lastReview:today,outcome:'correct'}};
  }
  window.WORDROOM_MEMORY={intervals,day,after,eligible,schedule};
})();
