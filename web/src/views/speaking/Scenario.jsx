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
];
export default function Scenario() {
  const [index, pick] = useState(0);
  const [,prompt,task,model] = situations[index];
  return <Card>
    <h2>Ответь собеседнику</h2>
    <label>Ситуация <select value={index} onChange={e=>pick(Number(e.currentTarget.value))}>
      {situations.map(([name],i)=><option key={name} value={i}>{name}</option>)}
    </select></label>
    <div key={index}>
      <p>{task}</p>
      <Recorder prompt={prompt}/>
      <details><summary>Сравнить с примером</summary><p lang="en">{model}</p>
        <p>Проверь, выполнил ли ты все части задания. Повтори ответ своими словами.</p>
      </details>
      <Button variant="ghost" onClick={()=>pick((index+1)%situations.length)}>Другая ситуация</Button>
    </div>
  </Card>;
}
