// The real result of an exam, if the learner wants to enter it. It stays in the own record; only with the separate consent
// two numbers and the year go to the server without the account (server/src/routes/exam-bank.js) to check the forecast.
import { useState } from 'preact/hooks';
import { Button, ConfirmDialog, Dialog, Field, TextInput, Toggle } from '../../../components/index.js';
import { api } from '../../../lib/api.js';
import { dayKey } from '../../../lib/date.js';
import { toastError, toastSuccess } from '../../../lib/toast.js';
import { isSignedIn } from '../../../lib/store.js';
import { savePlan, savedPlan } from './state.js';

export function RealResult({ exam, forecast }) {
  const real = savedPlan(exam.id)?.real ?? null, [open, setOpen] = useState(false), [drop, setDrop] = useState(false), [score, setScore] = useState(''), [share, setShare] = useState(false), [busy, setBusy] = useState(false);
  const value = Math.round(Number(score)), ok = score !== '' && value >= 0 && value <= 100;
  const save = async () => {
    setBusy(true);
    let shared = false;
    if (share && isSignedIn.peek()) try { await api.put(`/api/exams/${exam.id}/real`, { score: value, lo: Math.round(forecast.scaled?.lo ?? 0), hi: Math.round(forecast.scaled?.hi ?? 0), mid: Math.round(forecast.scaled?.mid ?? 0), variants: forecast.variants, year: Number(dayKey().slice(0, 4)), consent: true }); shared = true; } catch { toastError('Результат сохранён у тебя, но для сверки не отправлен.'); }
    savePlan(exam.id, { real: { score: value, at: Date.now(), shared, mid: Math.round(forecast.scaled?.mid ?? 0) } });
    setBusy(false); setOpen(false); toastSuccess('Результат сохранён');
  };
  const remove = async () => {
    if (real.shared) try { await api.del(`/api/exams/${exam.id}/real`); } catch { toastError('Сервер не ответил. Попробуй удалить ещё раз позже.'); setDrop(false); return; }
    savePlan(exam.id, { real: null }); setDrop(false);
  };
  return (
    <div>
      {real ? <p>Твой настоящий результат: <strong>{real.score}</strong>, прогноз перед ним был около {real.mid}. <button type="button" class="link-btn" onClick={() => setDrop(true)}>Удалить</button></p>
        : <button type="button" class="link-btn" onClick={() => setOpen(true)}>Уже сдал? Внести настоящий результат</button>}
      <Dialog open={open} onClose={() => setOpen(false)} title="Настоящий результат" size="s" footer={<Button disabled={!ok || busy} onClick={save}>Сохранить</Button>}>
        <div class="prep-form">
          <Field label="Балл из 100"><TextInput type="number" inputMode="numeric" min="0" max="100" value={score} onInput={(e) => setScore(e.currentTarget.value)} /></Field>
          {isSignedIn.value && <Toggle checked={share} onChange={setShare} label="Помочь проверить прогноз" hint="Отправим балл, прогноз, число вариантов и год. Преподаватель увидит только общую точность, когда таких результатов наберётся не меньше десяти. Отозвать можно в любой момент." />}
        </div>
      </Dialog>
      <ConfirmDialog open={drop} onClose={() => setDrop(false)} onConfirm={remove} title="Удалить результат?" text="Он исчезнет отсюда и из сверки прогноза." confirmLabel="Удалить" cancelLabel="Оставить" tone="danger" />
    </div>
  );
}
