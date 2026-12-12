import { useState } from 'preact/hooks';
import { request } from '../lib/api.js';
import { Dialog } from './Dialog.jsx';
import { Button } from './Button.jsx';
import './report.css';

export default function Report({target}){
  const [open,setOpen]=useState(false);
  const [message,setMessage]=useState('');
  const [status,setStatus]=useState('');
  const close=()=>{setOpen(false);setStatus('');};
  async function send(){
    setStatus('busy');
    try{
      await request('POST','/api/reports',{target:target.slice(0,400),message:message.trim()});
      setMessage('');setStatus('sent');
    }catch(error){setStatus(error.status===401?'login':error.status===429?'limit':'failed');}
  }
  return <>
    <button class="report-open" type="button" onClick={e=>{e.stopPropagation();setOpen(true);}}>Сообщить об ошибке</button>
    {open && <Dialog open title="Ошибка в материале" onClose={close}>
      <div class="report-form">
        <p>{target.slice(0,400)}</p>
        {status==='sent'?<p role="status">Спасибо. Сообщение передано на проверку.</p>:<>
          <label>Что исправить?
            <textarea class="input" rows={4} maxLength={700} value={message} onInput={e=>setMessage(e.currentTarget.value)} />
          </label>
          <p class="muted">На сервер уйдут описание и указанный выше материал. Не добавляй личные данные.</p>
          {status==='login' && <p role="alert">Для отправки <a href="#/account">войди в профиль</a>.</p>}
          {status==='limit' && <p role="alert">Слишком много сообщений. Попробуй завтра.</p>}
          {status==='failed' && <p role="alert">Не удалось отправить. Проверь подключение и повтори.</p>}
          <Button type="button" onClick={send} disabled={status==='busy'||message.trim().length<3}>Отправить на проверку</Button>
        </>}
      </div>
    </Dialog>}
  </>;
}
