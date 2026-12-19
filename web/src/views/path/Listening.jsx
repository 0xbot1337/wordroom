import { useEffect, useRef, useState } from 'preact/hooks';
import { Button, Select } from '../../components/index.js';
import { deviceVoices, play, stop } from '../../lib/speech.js';
import { shuffle } from '../../study/text.js';

// The task is deliberately neutral. Only the line gives the required detail.
const lines = [
  ['Кафе', 'We’re out of milk. Would you like your coffee black?', 'Yes, black is fine.', 'Yes, with lots of milk.', 'No, the bill is correct.', 'Out of milk означает, что молоко закончилось.'],
  ['Встреча', 'I can’t make it on Tuesday. Is Thursday any good for you?', 'Thursday works for me.', 'See you on Tuesday then.', 'I like it too.', 'Собеседник предлагает четверг вместо вторника.'],
  ['Поездка', 'The train is full. Shall we take the bus instead?', 'Sure. Where’s the bus stop?', 'Great, let’s get on the train.', 'Yes, I enjoyed my flight.', 'Instead указывает на замену поезда автобусом.'],
  ['На улице', 'Could you hold my bag while I tie my shoe?', 'Of course. Pass it to me.', 'No, those shoes are too big.', 'It’s in the next street.', 'Тебя просят подержать сумку.'],
  ['На работе', 'Please send me the chart, but leave out the sales figures.', 'Sure, I’ll remove those numbers first.', 'I’ll send just the sales figures.', 'I’ll buy a ticket.', 'Leave out значит «исключить».'],
  ['На занятии', 'Please work in pairs. You have ten minutes to compare your notes.', 'Shall we compare our notes together?', 'I’ll work on my own then.', 'I left ten minutes ago.', 'In pairs означает «в парах».'],
  ['Доставка', 'You’ll need to sign for the parcel. Will you be home before noon?', 'Yes, I can sign for it at eleven.', 'I’ll leave it at your door.', 'Yes, I’ll be back at six this evening.', 'Нужно расписаться за посылку до полудня.'],
  ['В гостях', 'I’m afraid the soup is a bit too hot. Could you pass me some water?', 'Here’s a glass of water.', 'Here’s some more hot soup.', 'I’ll turn up the heating.', 'Гость просит передать воду.'],
];

export function listening(turn) {
  const [title,line,answer,b,c,hint]=lines[turn%lines.length];
  return {title,turn,questions:[{line,answer,q:'Как ответишь собеседнику?',options:shuffle([answer,b,c]),hint}]};
}

export function ListenButton({line, turn=0, audio, patch, allowText}) {
  const voices=deviceVoices.value;
  const [selected,setSelected]=useState(null);
  const voice=voices.find(v=>v.key===selected) || voices[turn%voices.length];
  const [phase,setPhase]=useState('idle');
  const current=useRef(0);
  useEffect(()=>()=>{current.current++;stop();},[]);
  const hear=async()=>{
    const token=++current.current;
    setPhase('playing');
    let heard=false;
    try {
      heard=await play({text:line,voice:voice?.key||'device:default',onError:()=>{}});
    } catch { /* Leave the unplayed question ungraded. */ }
    if(token!==current.current)return;
    setPhase(heard?'idle':'error');
    if(heard)patch({plays:(audio.plays||0)+1,voice:voice?.key||'default'});
  };
  return <div class="path-stack">
    {voices.length>1 && <label>Голос устройства
      <Select value={voice.key} disabled={phase==='playing'} onChange={setSelected}
        options={voices.map(v=>({value:v.key,label:v.name+' ('+v.lang+')'}))}/>
    </label>}
    <Button onClick={hear} disabled={phase==='playing'}>{phase==='playing'?'Слушай…':audio.plays?'Послушать ещё раз':'Послушать'}</Button>
    {phase==='error' && <p role="alert">Озвучка недоступна. Попробуй ещё раз или продолжи без звука.</p>}
    {allowText && <button class="path-link" onClick={()=>patch({transcript:true})}>Перейти к тексту без оценки на слух</button>}
  </div>;
}
