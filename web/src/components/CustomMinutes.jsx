import {useState} from 'preact/hooks';
import {Button} from './index.js';
import './custom-minutes.css';

export function CustomMinutes({value,onChange,label='Длительность занятия',choices=[],active=true}) {
  const [draft,set]=useState(null);
  const valid=Number.isInteger(Number(draft)) && Number(draft)>=1 && Number(draft)<=240;
  const apply=()=>{if(valid){onChange(Number(draft));set(null)}};
  const custom=active&&!choices.includes(Number(value));
  return <div class="custom-minutes">
    {draft===null ? <Button type="button" variant="ghost" onClick={()=>set(String(value))}>
      {custom?value+' мин · изменить':'Своё время'}
    </Button> : <>
      <label>{label}, мин
        <input aria-label={label+' в минутах'} type="number" min="1" max="240" step="1" inputMode="numeric"
          ref={node=>{if(node&&node!==document.activeElement&&!node.dataset.ready){node.dataset.ready='1';node.focus();node.select()}}}
          value={draft} onInput={e=>set(e.currentTarget.value)}
          onKeyDown={e=>{if(['Enter','Escape'].includes(e.key)){e.preventDefault();e.stopPropagation();if(e.key==='Escape')set(null);else apply()}}}/>
      </label>
      <Button type="button" disabled={!valid} onClick={apply}>Применить</Button>
      <Button type="button" variant="ghost" onClick={()=>set(null)}>Отмена</Button>
      {!valid&&<small role="alert">Введи целое число от 1 до 240.</small>}
    </>}
  </div>;
}
