import { useState } from 'preact/hooks';
import { Button, Card } from '../../components/index.js';
import Recorder from './Recorder.jsx';

const situations = [
  ['A1 · В кафе','Would you like anything else with your sandwich?', 'Закажи напиток и спроси цену.', 'Could I have some tea, please? How much is that altogether?'],
  ['A2 · В гостинице','What seems to be the problem with your room?', 'Опиши проблему и попроси поменять номер.', 'The window won’t close and it’s quite cold. Could I move to another room?'],
  ['B1 · Перенос встречи','Can we still meet on Thursday afternoon?', 'Объясни, почему не можешь, и предложи другое время.', 'I’m afraid I have a dentist’s appointment then. Would Friday morning work for you?'],
  ['B2 · Собеседование','Tell me about a time you helped a colleague.', 'Назови конкретную трудность, своё действие и результат.', 'A new colleague was falling behind on reports, so I showed her how to automate the totals. By Friday she had caught up.'],
  ['C1 · Обсуждение проекта','Should we delay the launch to test the product again?', 'Сопоставь риск и затраты, предложи компромисс.', 'Although a delay would cost us a week of sales, a recall could be far more damaging. I’d suggest a limited release while we finish testing.'],
  ['C2 · Публичные дебаты','Do public libraries still justify their cost?', 'Признай сильную сторону возражения и уточни критерий оценки.', 'If we judge libraries solely by the number of books lent, the criticism has some merit. Yet that measure overlooks the quiet workspace and specialist advice people would otherwise have to pay for.'],
  ['A1 · На станции','Where would you like to go?', 'Назови город и попроси два билета.', 'Two tickets to York, please. Is there a train at ten?'],
  ['A1 · Знакомство','What do you like doing after school?', 'Назови занятие и человека, с которым проводишь время.', 'I like playing chess with my sister. We often play after dinner.'],
  ['A2 · Магазин','Can I help you with that jacket?', 'Уточни размер и попроси примерить.', 'Do you have this in a smaller size? Can I try it on?'],
  ['A2 · В гостях','What shall we cook tonight?', 'Предложи блюдо и скажи, что нужно купить.', 'Let’s make pasta. We have tomatoes but we need some cheese.'],
  ['B1 · Звонок в библиотеку','What is the problem with your loan?', 'Объясни задержку и попроси продлить срок.', 'I’m away until Friday and my book is due tomorrow. Could I keep it until Monday?'],
  ['B1 · Выходные','Why would you recommend that town?', 'Назови два преимущества и один недостаток.', 'The old town is beautiful and the museums are free, but parking can be difficult.'],
  ['B2 · Возврат заказа','Why are you requesting a refund?', 'Сопоставь описание и реальный товар. Предложи решение.', 'The listing promised a waterproof bag, yet my notes got wet in light rain. I’d like a refund rather than a replacement.'],
  ['B2 · Учёба','Would you prefer a group project or an individual assignment?', 'Обоснуй выбор и признай преимущество другого варианта.', 'I prefer working alone because I can set my own pace, although a group can spot mistakes I might miss.'],
  ['C1 · Переговоры','Can we deliver the entire order by Friday?', 'Объясни ограничение и договорись о частичной поставке.', 'Given the delay at customs, Friday is realistic for half the order. Could we split the shipment at our expense?'],
  ['C1 · Город','Should the city make public transport free?', 'Обсуди компромисс между доступностью и качеством.', 'Free travel might encourage commuters to leave their cars at home, provided the city can fund additional services at peak times.'],
  ['C2 · Научная дискуссия','How convincing is a survey based entirely on volunteers?', 'Обозначь границы вывода и предложи способ проверки.', 'Volunteers may have unusually strong opinions. I would treat the findings as exploratory and compare them with a randomly selected sample.'],
  ['C2 · Журналистика','When can a technically accurate headline be misleading?', 'Приведи пример и предложи более точную формулировку.', 'A headline announcing a doubling of complaints sounds alarming until we learn that the figure rose from one to two. Giving both counts would restore perspective.'],
];
const followUps = [
  'Would you like that here or to go?', 'Would a room on the second floor be all right?',
  'What time would be best for you?', 'How did you know your help made a difference?',
  'Which tests would you prioritise and why?', 'How could a council measure those wider benefits?',
  'Would you like single or return tickets?', 'Where do you usually do that?',
  'Which colour would you like to try?', 'Who can go shopping and when?',
  'What if someone else has already reserved the book?', 'How would you spend a rainy afternoon there?',
  'Would you accept store credit instead?', 'How would you handle a disagreement on a team?',
  'How would you reassure a customer who needs everything at once?', 'Where should the extra funding come from?',
  'How would you account for people who decline to respond?', 'How would you keep the headline engaging while providing context?',
];
export default function Scenario() {
  const [index, pick] = useState(0);
  const [second, follow] = useState(false);
  const [level, filter] = useState('');
  const choices = situations.map(([title],i)=>({title,i})).filter(x=>x.title.startsWith(level));
  const select = i => {pick(i);follow(false);};
  const next = choices[(choices.findIndex(x=>x.i===index)+1)%choices.length].i;
  const [,prompt,task,model] = situations[index];
  return <Card class="situation">
    <h2>Ответь собеседнику</h2>
    <label>Уровень <select value={level} onChange={e=>{
      const value=e.currentTarget.value;
      filter(value); select(situations.findIndex(([title])=>title.startsWith(value)));
    }}>
      <option value="">Все уровни</option>
      {['A1','A2','B1','B2','C1','C2'].map(l=><option key={l}>{l}</option>)}
    </select></label>
    <label>Ситуация <select value={index} onChange={e=>select(Number(e.currentTarget.value))}>
      {choices.map(({title,i})=><option key={title} value={i}>{title}</option>)}
    </select></label>
    <div key={index}>
      <p>{task}</p>
      <Recorder prompt={prompt}/>
      <details><summary>Сравнить с примером</summary><p lang="en">{model}</p>
        <p>Проверь, выполнил ли ты все части задания. Повтори ответ своими словами.</p>
      </details>
      {second ? <Recorder prompt={followUps[index]}/> :
        <Button variant="secondary" onClick={()=>follow(true)}>Ещё вопрос</Button>}
      <Button variant="ghost" onClick={()=>select(next)}>Другая ситуация</Button>
    </div>
  </Card>;
}
