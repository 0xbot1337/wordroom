import { useState } from 'preact/hooks';
import { sendReport } from '../lib/reports.js';
import { Dialog } from './Dialog.jsx';
import { Button } from './Button.jsx';
import { Chip } from './Chip.jsx';
import './report.css';

const REASONS=['Ошибка в примере','Неверный перевод','Мой ответ тоже подходит','Проблема со звуком'];

/** Remarks on a task of an exam: [id for the server, label]. */
const EXAM=[['key','Неправильный ключ'],['several','Несколько правильных вариантов'],['unclear','Непонятное объяснение'],['grammar','Грамматическая ошибка'],['translation','Ошибка перевода'],['typo','Опечатка'],['context','Не хватает контекста'],['technical','Техническая проблема'],['other','Другое']];

/** `exam`: { exam, group, item, version } of a task: the remark goes to the queue of moderation with a category. `context()` adds what is on the screen now (the sentence of a task) to the remark. */
export default function Report({target,context,exam=null}){
  const [subject,setSubject]=useState(null);
  const [reason,setReason]=useState('');
  const [message,setMessage]=useState('');
  const [status,setStatus]=useState('');
  const close=()=>{setSubject(null);setStatus('');};
  const text=[reason,message.trim()].filter(Boolean).join('. ');
  async function send(){
    setStatus('busy');
    const result=await sendReport({target:subject,message:text,...(exam?{exam:{exam:exam.exam,group:exam.group,item:exam.item,version:exam.version??'',category:EXAM.find(([,t])=>t===reason)?.[0]??'other'}}:{})});
    if(result!=='failed'){setMessage('');setReason('');}
    setStatus(result);
  }
  return <>
    <button class="report-open" type="button" onClick={e=>{e.stopPropagation();setSubject([target,context?.()].filter(Boolean).join(' · ').slice(0,400));}}>Сообщить об ошибке</button>
    {subject!==null && <Dialog open title="Ошибка в материале" onClose={close}>
      <div class="report-form">
        <p>{subject}</p>
        {status==='sent'?<p role="status">Спасибо. Сообщение передано на проверку.</p>
        :status==='saved'?<p role="status">Сейчас отправить не вышло. Сообщение сохранено на этом устройстве и уйдёт само, когда появится связь с сервером.</p>:<>
          <div class="report-reasons" role="group" aria-label="Что не так">
            {(exam?EXAM.map(([,t])=>t):REASONS).map(r=><Chip key={r} selected={reason===r} onClick={()=>setReason(reason===r?'':r)}>{r}</Chip>)}
          </div>
          <label>Подробнее, если нужно
            <textarea class="input" rows={3} maxLength={600} value={message} onInput={e=>setMessage(e.currentTarget.value)} />
          </label>
          <p class="muted">Уйдут описание и материал, указанный выше. Вход не нужен. Не добавляй личные данные.</p>
          {status==='failed' && <p role="alert">Не удалось отправить. Попробуй ещё раз.</p>}
          <Button type="button" onClick={send} disabled={status==='busy'||text.length<3}>Отправить на проверку</Button>
        </>}
      </div>
    </Dialog>}
  </>;
}
