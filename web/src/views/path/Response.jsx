import { useState } from 'preact/hooks';
import { Button, WritingHints } from '../../components/index.js';
import Recorder from '../speaking/Recorder.jsx';

const criteria=[
  ['Собеседнику ясна цель?', 'Цель неясна', 'Нужно уточнение', 'Можно действовать'],
  ['Как ты построил фразу?', 'По образцу', 'С подсказкой', 'Самостоятельно'],
  ['Понятна ли ключевая деталь?', 'Потерялась', 'После повтора', 'Сразу'],
];

export const rated=reply=>reply?.ratings?.length===3 && criteria.every((_,i)=>[0,1,2].includes(reply.ratings[i]));

// Only mode and rubric go into history. Keep free text and the recorder in this step.
export function Response({quiet,reply,patch,model,phrase}) {
  const [text,setText]=useState('');
  const previous=reply.previous||[];
  const submit=mode=>patch({mode,ratings:[]});
  const retry=()=>{
    setText('');
    patch({mode:null,ratings:[],previous:[...previous,{mode:reply.mode,ratings:reply.ratings}]});
  };
  return <section class="path-stack" aria-label="Свободный ответ">
    {!reply.mode && <>
      <p>{previous.length?'Сформулируй ответ ещё раз своими словами.':'Сначала ответь по-английски своими словами.'}</p>
      <label>Твоя реплика
        <textarea class="input" lang="en" rows={2} maxLength={700} value={text} onInput={e=>setText(e.currentTarget.value)}/>
      </label>
      <Button disabled={!/[a-z]/i.test(text)} onClick={()=>submit('written')}>Ответ готов</Button>
    </>}
    {reply.mode==='written' && text && <><p class="path-reply" lang="en">{text}</p><WritingHints text={text} delay={0}/></>}
    {!quiet && reply.mode!=='written' && <Recorder key={previous.length} prompt="Можно обойтись без записи. Если запишешь ответ, прослушай его перед самооценкой."/>}
    {!quiet && !reply.mode && <Button variant="secondary" onClick={()=>submit('spoken')}>Я ответил вслух</Button>}
    {reply.mode && model && <>
      <p>Один из возможных ответов</p>
      <p class="path-line" lang="en">{model}</p>
      {phrase && <p>Проверь, удалось ли тебе передать смысл выражения «<span lang="en">{phrase}</span>» в своей фразе.</p>}
      <h3>Самооценка · попытка {previous.length+1}</h3>
      <p class="muted">Сравни свою реплику с образцом. Приложение не оценивает произношение или грамматику.</p>
      {criteria.map(([title,...labels],i)=><fieldset class="path-rubric" key={title}>
        <legend>{title}</legend>
        {labels.map((label,j)=><label key={j}>
          <input type="radio" name={'criterion-'+i} checked={reply.ratings[i]===j} onChange={()=>{
            const ratings=reply.ratings.slice();
            ratings[i]=j;
            patch({ratings});
          }}/>{label}
        </label>)}
      </fieldset>)}
      {previous.length>0 && <p>Прошлая попытка — {criteria.map((row,i)=>row[previous.at(-1).ratings[i]+1]).join(', ')}.</p>}
      <Button variant="secondary" disabled={!rated(reply)} onClick={retry}>Попробовать ещё раз</Button>
    </>}
  </section>;
}
