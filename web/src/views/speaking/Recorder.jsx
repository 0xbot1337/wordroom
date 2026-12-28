import { useEffect, useRef, useState } from 'preact/hooks';
import { Mic, Square, Trash2 } from 'lucide-preact';
import { Button } from '../../components/index.js';
import './recorder.css';
import { recordActivity } from '../../lib/study.js';
import { cue, frame } from '../path/voice.js';

function dispose(job) {
  if (!job) return;
  clearInterval(job.timer);
  clearInterval(job.meter);
  if (job.rec?.state === 'recording') job.rec.stop();
  job.stream?.getTracks().forEach(track=>track.stop());
  job.ctx?.close().catch(()=>{});
  if (job.url) URL.revokeObjectURL(job.url);
}

export default function Recorder({ prompt, target }) {
  const ref = useRef(null);
  const [phase,setPhase] = useState('idle');
  const [seconds,setSeconds] = useState(0);
  const [clip,setClip] = useState(null);
  const reset = () => {
    const job=ref.current;
    ref.current=null;
    dispose(job);
    setClip(null); setSeconds(0); setPhase('idle');
  };
  useEffect(()=>()=>{const job=ref.current; ref.current=null; dispose(job);},[]);
  const start = async () => {
    reset();
    const job={};
    ref.current=job;
    setPhase('waiting');
    const fail=()=>{
      if (ref.current!==job) return;
      reset(); setPhase('error');
    };
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error();
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if (job!==ref.current) { stream.getTracks().forEach(t=>t.stop()); return; }
      job.stream=stream;
      const rec = job.rec=new MediaRecorder(stream);
      let samples=0, loud=0, silence=0, longest=0;
      const chunks=[], frames=[];
      let analyser, bytes;
      try {
        job.ctx=new AudioContext();
        analyser=job.ctx.createAnalyser();
        job.ctx.createMediaStreamSource(stream).connect(analyser);
        bytes=new Uint8Array(analyser.fftSize);
        if(target){
          analyser.smoothingTimeConstant=0;
          const bins=new Float32Array(analyser.frequencyBinCount);
          job.meter=setInterval(()=>frames.push(frame(analyser,job.ctx.sampleRate,bytes,bins)),25);
        }
      } catch { analyser=null; }
      rec.ondataavailable=e=>{ if(e.data.size) chunks.push(e.data); };
      rec.onerror=fail;
      rec.onstop=()=>{
        if (job!==ref.current) return;
        dispose(job);
        if (!chunks.length) return fail();
        job.url=URL.createObjectURL(new Blob(chunks,{type:rec.mimeType || chunks[0].type}));
        const duration=Math.round((performance.now()-begin)/1000);
        const tip=samples && loud/samples<0.08 ? 'Почти не слышно голоса. Проверь микрофон и попробуй ближе к нему.'
          : duration<15 ? 'Добавь деталь и объясни причину с помощью because.'
          : longest>=35 ? 'Есть длинная пауза. Соедини мысли словами for example или however.'
          : 'Прослушай ответ. Попробуй передать ту же мысль другими словами.';
        const result=target && cue(frames,target.stress);
        const feedback=!target?tip:result==null?'Не удалось уверенно различить звуки. Запиши одно слово в тишине или сравни на слух.':
          (target.stress?'По громкости и длине сильнее '+(result?'второй':'первый')+' слог.':'Начальный шум ближе к '+target.labels[result]+'.')+
          (result===target.index?' Похоже на образец.':' Сравни с образцом ещё раз.');
        setClip({url:job.url,duration,tip:feedback}); setPhase('done');
        // Silence into the microphone is not practice.
        if (duration >= 2 && !(samples && loud / samples < 0.08)) recordActivity(duration * 1000, { goal: false, skill: 'speaking' });
      };
      rec.start();
      const begin=performance.now();
      setPhase('recording');
      job.timer=setInterval(()=>{
        const elapsed=(performance.now()-begin)/1000;
        setSeconds(Math.floor(elapsed));
        if (analyser && job.ctx.state==='running') {
          analyser.getByteTimeDomainData(bytes);
          const voiced=bytes.some(x=>Math.abs(x-128)>6);
          samples++;
          if (voiced) {loud++; silence=0;}
          else longest=Math.max(longest,++silence);
        }
        if (elapsed>=(target?5:90) && rec.state==='recording') rec.stop();
      },100);
    } catch { fail(); }
  };
  return <section class="recorder" aria-label="Тренировка речи">
    <h3>Ответь вслух</h3>
    <p>{prompt}</p>
    <p class="muted">До {target?5:90} секунд. Запись остаётся в этой вкладке и удаляется при выходе из тренажёра.</p>
    <div class="recorder-actions">
      {phase==='recording' ? <Button icon={Square} onClick={()=>ref.current?.rec?.state==='recording' && ref.current.rec.stop()}>Остановить · {seconds} с</Button>
        : phase==='waiting' ? <Button variant="secondary" onClick={reset}>Отменить запрос микрофона</Button>
        : <Button icon={Mic} onClick={start}>{clip?'Записать заново':'Записать ответ'}</Button>}
      {clip && <Button variant="ghost" icon={Trash2} onClick={reset}>Удалить</Button>}
    </div>
    {phase==='error' && <p role="alert">Запись недоступна. Проверь разрешение микрофона в браузере или потренируйся вслух без записи.</p>}
    {clip && <><audio controls src={clip.url} aria-label="Мой ответ" />
      <p role="status">{clip.duration} с · {clip.tip}</p>
      <p class="muted">{target?'Это ориентир по акустике. Микрофон и шум могут исказить результат.':'Оценка по длительности и громкости. Проверь по записи, понятно ли звучит мысль и привёл ли ты пример.'}</p></>}
  </section>;
}
