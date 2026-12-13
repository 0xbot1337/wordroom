// The first successful decision changes the next scene. Alternate replies are genuine, but miss the task.
import { material } from '../../lib/content.js';
import { moreScripts } from './scenarios.js';
import { nuances } from './nuances.js';

export const scripts=[
 ['travel','В аэропорту','Your flight has been cancelled. How can I help?', 'Доберись до Лондона сегодня.',
  ['Could you put me on the next flight to London?', 'I would like a refund instead.', 'I can travel next week.'],
  'A refund возвращает деньги. Чтобы улететь сегодня, попроси другой рейс.',
  'There is a seat at six, with a connection in Paris.','The direct flight is full, but you can fly via Paris.',
  'Узнай, нужно ли забирать багаж в Париже.', ['Do I need to collect my bag in Paris?', 'Where is passport control?', 'Is the flight on time?'],
  'Collect my bag значит «забрать багаж».','No, your bag will go straight to London.'],
 ['travel','В отеле','Welcome. Your room will be ready at three.', 'Попроси оставить чемодан на хранение до заселения.',
  ['Could I leave my suitcase here until then?', 'Could I have a room with a view?', 'Can I check out at three?'],
  'Leave my suitcase — оставить чемодан. Check out означает выезд.',
  'Of course. Here is your luggage receipt.','We also offer luggage storage for our guests.',
  'Уточни стоимость хранения.', ['Is there a charge for storage?', 'Is breakfast included?', 'How far is the station?'],
  'A charge — плата за услугу.', 'It is free for all guests.'],
 ['life','В ресторане','Are you ready to order?', 'Уточни, есть ли орехи в супе.',
  ['Does the soup contain nuts?', 'Can I have some soup?', 'Could we have the bill?'],
  'Contain спрашивает о составе.', 'Yes, but our tomato salad is nut-free.', 'Please note that the soup contains nuts. The salad is nut-free.',
  'Закажи салат вместо супа.', ['I’ll have the salad instead, please.', 'Two soups, please.', 'Do you serve tea?'],
  'Instead показывает замену.', 'Certainly. One salad coming up.'],
 ['life','Знакомство','Hi, I’m Alex. Is this your first time here?', 'Представься и поддержи разговор вопросом.',
  ['Yes, I’m Sam. How about you?', 'Yes, it is.', 'Hello, I’m Sam.'],
  'How about you? возвращает вопрос собеседнику.', 'I come every Friday for the music.', 'There is live music every Friday.',
  'Предложи встретиться через неделю.', ['Shall we meet here next Friday?', 'What time is it now?', 'I was here last week.'],
  'Shall we…? подходит для совместного предложения.', 'Great. See you at seven.'],
 ['work','На собеседовании','Tell me about a problem you solved.', 'Опиши свою работу и измеримый результат.',
  ['I redesigned our form and cut waiting time by half.', 'I enjoy working in a team.', 'I would like to learn more.'],
  'Cut by half показывает конкретный результат.', 'How did you measure the improvement?', 'Could you give an example with data?',
  'Сравни показатели до и после.', ['We compared the average times before and after the change.', 'I asked for a bigger team.', 'We hope to check next year.'],
  'Compared указывает, как проверили результат.', 'Thanks. That gives me a clearer picture.'],
 ['work','Деловая переписка','Can you send the draft by noon?', 'Срок не подходит. Предложи отправить в 15 часов.',
  ['Would 3 pm work for you instead?', 'Yes, by noon.', 'I sent it yesterday.'],
  'Would … work for you? — вежливое согласование времени.', 'Three is fine. Please include the budget.', 'Let’s agree on three and include the budget.',
  'Подтверди время и содержание.', ['I’ll send the draft and budget by three.', 'I can call at four.', 'What day is it?'],
  'By three означает «не позднее трёх».', 'Perfect. Thank you.'],
 ['study','В библиотеке','Your books are due tomorrow.', 'Продли срок на неделю.',
  ['Could I renew them for a week?', 'I will return them now.', 'Can I buy a notebook?'],
  'Renew означает продлить срок.', 'Yes, except for the history book.', 'One book cannot be renewed. It is the history book.',
  'Узнай, где вернуть книгу.', ['Where can I drop it off?', 'When was it written?', 'How many pages are there?'],
  'Drop off здесь значит «сдать».', 'Use the box by the entrance.'],
 ['study','После занятия','Do you have any questions about the assignment?', 'Уточни требуемый объём эссе.',
  ['How many words should I write?', 'Can I borrow your pen?', 'When does class start?'],
  'How many words уточняет объём.', 'About a thousand words, with references.', 'The essay should be a thousand words long.',
  'Уточни крайний срок.', ['When is it due?', 'How long is the title?', 'Where is my seat?'],
  'Due указывает срок сдачи.', 'By Friday evening.'],
 ...moreScripts,
];

export function editableDialogue(scene){
  return {lines:[...scene.slice(2),...nuances[scene[1]]]};
}
export function conversation(goal,n,level,picked,seen=[]){
  // Visit every situation once per cycle. Alternate a preferred topic with other goals.
  const preferred=scripts.filter(x=>x[0]===goal);
  const others=scripts.filter(x=>x[0]!==goal);
  const cycle=[];
  for(const entry of preferred) cycle.push(entry,...others.splice(0,2));
  cycle.push(...others);
  const recent=new Set(seen.slice(1-scripts.length));
  const order=cycle.slice(n%cycle.length).concat(cycle.slice(0,n%cycle.length));
  const scene=scripts.find(s=>s[1]===picked) || order.find(s=>!recent.has(s[1])) || order[0];
  const title=scene[1];
  const {lines}=material('story:dialogue-'+title,editableDialogue(scene));
  const [start,task,answers,hint,yes,no,second,choices,tip,end]=lines;
  const questions=[{q:task,line:start,options:answers,hint},{q:second,line:yes,fallback:no,options:choices,hint:tip}];
  if(['B2','C1','C2'].includes(level)){
    const [line,options,why]=lines.slice(10);
    questions.push({q:level==='B2'?'Что имеет в виду собеседник?':'What does the speaker imply?',line,options,hint:why});
  }
  return {title,end:questions.length===2?end:null,questions:questions.map((x,i)=>{
    const options=level==='A1'?[x.options[0],x.options[1+(Math.floor(n/scripts.length)%2)]]:x.options;
    const offset=(i+n+1+Math.floor(n/scripts.length))%options.length;
    return {...x,answer:options[0],options:options.slice(offset).concat(options.slice(0,offset))};
  })};
}
