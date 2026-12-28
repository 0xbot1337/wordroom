import { dayKey, daysBetween, addDays, isValidDayKey } from '../../lib/date.js';
import { LEVELS as levels } from '../../lib/labels.js';
import { progress } from '../../lib/store.js';
import { prompts } from './transfer.js';

export const goals={life:'Общение',travel:'Путешествия',work:'Работа',study:'Учёба и экзамены'};
export const names={read:'Чтение',talk:'Диалог',listen:'Ответ на слух',sound:'Звуки и ударение',fix:'Разбор ошибок',transfer:'Слово в новой ситуации'};
/** Minutes of practice added to a daily lesson: two short tasks. */
export const minutes = 4;
export const duration = {read:2,talk:2,listen:2,sound:2,fix:1,transfer:2};

// Keep days independently of the 100 most recent blocks. Older profiles only have history.
export function activeDates(data) {
  const dates=data.activeDates ?? (data.history||[]).map(h=>h.date).filter(d=>!data.start || d>=data.start);
  return [...new Set(dates.filter(isValidDayKey))].sort();
}

/** `theory.path` with one more finished block: { date, kind, score, … }. */
export function logBlock(path, entry) {
  const p=path||{}, dates=activeDates(p);
  if(!dates.includes(entry.date))dates.push(entry.date);
  return {...p,start:p.start||entry.date,activeDates:dates,
    counts:{...p.counts,[entry.kind]:(p.counts?.[entry.kind]||0)+1},
    history:[...(p.history||[]),entry].slice(-100)};
}

export function nextTransfer(data,items,date) {
  const cutoff=addDays(date,-7);
  let next=null;
  for(const id of Object.keys(prompts)){
    const item=items.get('words:'+id);
    if(!['review','known'].includes(item?.status) || !isValidDayKey(item.firstSeen))continue;
    if(item.firstSeen>cutoff || data.transfers?.[id]?.firstSeen===item.firstSeen)continue;
    // Give today's D7 priority over the backlog. A missed check stays available.
    if(!next || item.firstSeen>next.firstSeen)next={id,firstSeen:item.firstSeen};
  }
  return next;
}

export function schedule(data={},settings={},date=dayKey(),quiet=settings.listening===false,items=progress.value) {
  const dates=activeDates(data).filter(d=>d<=date);
  const age=dates.filter(d=>d<date).length;
  const history=data.history??[];
  const week=Math.floor(dates.length/7);
  const recent=history.filter(h=>Number.isFinite(h.score)).slice(-8);
  const accuracy=recent.length?recent.reduce((s,x)=>s+x.score,0)/recent.length:null;
  const level=levels.indexOf(settings.level);
  const adjust=accuracy==null?0:accuracy<.55?-1:recent.length>=5 && accuracy>=.85?1:0;
  const phase=Math.min(2,Math.floor(week/4));
  const order=['read','talk','listen','fix','sound'];
  const priority={life:'talk',study:'fix',travel:'talk',work:'read'}[data.goal]||'read';
  const rotation=[...order,priority,age>=56?'talk':age>=28?'sound':'read'];
  const budget=minutes;
  const done=dates.includes(date)?history.filter(h=>h.date===date).map(h=>h.task||h.kind):[];
  const transfer=nextTransfer(data,items,date);
  const last=dates[age-1];
  const prior=last && daysBetween(last,date)>1 && history.findLast(h=>h.date<=last &&
    Object.hasOwn(names,h.kind) && (h.kind!=='transfer' || transfer) && !(quiet && ['sound','listen'].includes(h.kind)));
  const resume=prior && !done.length?prior.kind:null;
  const trouble=Object.values(data.errors||{}).some(e=>e>0);
  const first=trouble && age%2===1?'fix':rotation[age%7];
  let left=budget;
  const tasks=[];
  for(const kind of new Set([transfer || done.includes('transfer')?'transfer':null,prior?.kind,first,priority,...order])){
    if(!kind)continue;
    if(quiet && (kind==='sound'||kind==='listen'))continue;
    if(duration[kind]<=left){ left-=duration[kind]; if(!done.includes(kind))tasks.push(kind); }
  }
  return {tasks,budget,week,phase,accuracy,assessed:recent.length,activeDays:dates.length,resume,transfer,
    level:levels[Math.min(5,Math.max(0,Math.max(0,level)+adjust))]};
}

export const drills={
  article:['Артикли','Перед единичным исчисляемым предметом при первом упоминании нужен a или an. Перед гласным звуком выбирай an.',
    ['She ate ___ apple.','an','a','—'],['We need ___ umbrella.','an','a','—'],['He is ___ teacher.','a','an','—']],
  prep:['Предлоги','Для дней используй on, для времени на часах — at, для месяцев — in.',
    ['We meet ___ Monday.','on','at','in'],['Call me ___ noon.','at','on','in'],['I was born ___ May.','in','on','at']],
  order:['Порядок слов','В прямом вопросе поставь вспомогательный глагол перед подлежащим. После do или does используй базовую форму.',
    ['Where ___?','do you live','you live','live you'],['When ___?','does he work','he works','does he works'],['What ___?','do they need','they need','need they']],
  agreement:['Форма глагола','В Present Simple после he, she или it добавь -s или -es. После I, you, we, they оставь базовую форму.',
    ['She ___ chess every day.','plays','play','playing'],['They often ___ here.','meet','meets','meeting'],['He usually ___ TV.','watches','watch','watching']],
  tense:['Время глагола','Завершённое событие с указанием прошедшего времени требует Past Simple. Для привычки в настоящем выбери Present Simple.',
    ['Yesterday we ___ to the park.','went','go','will go'],['We ___ there every week.','go','went','going'],['I ___ her last Friday.','saw','see','will see']],
  modal:['Модальные глаголы','После can, must и should употребляется базовая форма глагола без to.',
    ['She can ___ well.','swim','swims','to swim'],['He must ___ now.','leave','leaves','to leave'],['You should ___ her.','call','to call','calling']]
};

export function diagnose(answer,expected,topic=''){
  const tokens=s=>String(s??'').toLowerCase().match(/[a-z']+/g)??[];
  const a=tokens(answer), b=tokens(expected);
  if(!a.length||!b.length||a.join(' ')===b.join(' '))return null;
  if([...a].sort().join(' ')===[...b].sort().join(' '))return 'order';
  if(/modal|модаль/i.test(topic))return 'modal';
  const strip=(xs,re)=>xs.filter(x=>!re.test(x)).join(' ');
  for(const [key,re] of [['article',/^(a|an|the)$/],['prep',/^(on|in|at|to|of|by|with|for|from|into|about)$/]]){
    if(strip(a,re)===strip(b,re))return key;
  }
  if(/-ies|third person/i.test(topic)||a.length===1 && b.length===1 && (a[0]+'s'===b[0]||b[0]+'s'===a[0]) && /present|verb/i.test(topic))return 'agreement';
  if(/simple|tense|continuous|perfect|времен/i.test(topic))return 'tense';
  return null;
}
