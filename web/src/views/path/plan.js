import { dayKey, daysBetween } from '../../lib/date.js';
import { LEVELS as levels } from '../../lib/labels.js';

export const goals={life:'Общение',travel:'Путешествия',work:'Работа',study:'Учёба и экзамены'};
export const names={read:'Чтение',talk:'Диалог',sound:'Произношение',fix:'Разбор ошибок'};
export const minutes = value => value>=30?6:value>=15?4:2;
export const duration = {read:2,talk:2,sound:2,fix:1};
export function schedule(data={},settings={},date=dayKey(),quiet=false) {
  const age=Math.max(0,daysBetween(data.start || date,date));
  const history=data.history??[];
  const week=Math.floor(age/7);
  const recent=history.slice(-8);
  const accuracy=recent.length?recent.reduce((s,x)=>s+x.score,0)/recent.length:null;
  const level=levels.indexOf(settings.level);
  const adjust=accuracy==null?0:accuracy<.55?-1:recent.length>=5 && accuracy>=.85?1:0;
  const phase=Math.min(2,Math.floor(week/4));
  const order=['read','talk','sound','fix'];
  const priority={life:'talk',study:'fix',travel:'talk',work:'read'}[data.goal]||'read';
  const rotation=[...order,priority,phase===2?'talk':'read',phase===1?'sound':priority];
  const budget=minutes(settings.dailyMinutes??15);
  const done=history.filter(h=>h.date===date).map(h=>h.kind);
  const trouble=Object.values(data.errors||{}).some(e=>e>0);
  const first=trouble && age%2===1?'fix':rotation[age%7];
  let left=budget;
  const tasks=[];
  for(const kind of new Set([first,priority,...order])){
    if(kind==='sound' && quiet)continue;
    if(duration[kind]<=left){ left-=duration[kind]; if(!done.includes(kind))tasks.push(kind); }
  }
  return {tasks,budget,week,phase,accuracy,level:levels[Math.min(5,Math.max(0,Math.max(0,level)+adjust))]};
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
