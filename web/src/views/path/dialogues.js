// The first successful decision changes the next scene. Alternate replies are genuine, but miss the task.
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
  'Due указывает срок сдачи.', 'By Friday evening.']
];

export function conversation(goal,n,level){
  const pool=scripts.filter(x=>x[0]===goal);
  const scene=n%3===2 || !pool.length?scripts[(n+1)%scripts.length]:pool[n%pool.length];
  const [,title,start,task,answers,hint,yes,no,second,choices,tip,end]=scene;
  return {title,end,questions:[{q:task,line:start,options:answers,hint},{q:second,line:yes,fallback:no,options:choices,hint:tip}].map((x,i)=>{
    const options=x.options.slice(0,level==='A1'?2:3),offset=(i+n+1)%options.length;
    return {...x,answer:options[0],options:options.slice(offset).concat(options.slice(0,offset))};
  })};
}
