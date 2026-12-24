// The lesson sheet: words with transcription, translation, example and an empty line, plus speaking tasks.
// It is copied as text and printed from a copy placed directly in <body> (Students.css hides the rest on paper).
import { createPortal } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { dayKey } from '../../lib/date.js';
import { WORD_FORMS, countLabel } from '../../lib/labels.js';
import { isGerman } from './StudentData.js';
import { lessonTasks, sheetText, sheetTitle } from './StudentLesson.js';

function SheetBody({ words, tasks }) {
  return (
    <>
      <ol class="st-sheet">
        {words.map((w) => (
          <li key={w.key}>
            <p>
              <strong class="st-word__en" lang={isGerman(w.key) ? 'de' : 'en'}>{w.en}</strong>
              {w.ipa && <> <span class="ipa">/{w.ipa}/</span></>}
              {w.ru && <> — {w.ru}</>}
            </p>
            {w.ex && <p class="st-sheet__example" lang={isGerman(w.key) ? 'de' : 'en'}>{w.ex}</p>}
            <p class="st-sheet__line">Твоё предложение:</p>
          </li>
        ))}
      </ol>
      <h4>Говорим вслух</h4>
      <ol class="st-tasks">{tasks.map((t) => <li key={t}>{t}</li>)}</ol>
    </>
  );
}

export function StudentSheet({ name, words, onMark, onClose, busy }) {
  const [round, setRound] = useState(0);
  const [date, setDate] = useState(dayKey());
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState('');
  const title = useRef(null);
  const tasks = useMemo(() => lessonTasks(words, round), [words, round]);
  useEffect(() => {
    title.current?.focus();
    document.documentElement.classList.add('st-printing');
    return () => document.documentElement.classList.remove('st-printing');
  }, []);

  async function copy() {
    const text = sheetText({ student: name, date, words, tasks });
    setManual('');
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Лист скопирован.');
    } catch {
      setManual(text);
      setMessage('Браузер не дал доступ к буферу обмена. Скопируй текст из поля ниже.');
    }
  }

  return (
    <section class="st-block" aria-labelledby="student-sheet-title">
      <button type="button" onClick={onClose}>← К словам ученика</button>
      <h3 id="student-sheet-title" tabIndex={-1} ref={title}>Лист урока: {countLabel(words.length, WORD_FORMS)}</h3>
      <div class="desk-row">
        <button type="button" class="primary" onClick={copy}>Скопировать текст</button>
        <button type="button" onClick={() => window.print()}>Напечатать</button>
        <button type="button" onClick={() => setRound(round + 1)}>Другие задания</button>
      </div>
      <div class="st-mark">
        <label class="st-field">Дата урока
          <input type="date" value={date} max={dayKey()} onInput={(e) => setDate(e.currentTarget.value)} />
        </label>
        <button type="button" disabled={busy || !date || date > dayKey()} onClick={() => onMark(date, true)}>Отметить: слова были на уроке</button>
        <button type="button" disabled={busy || !date} onClick={() => onMark(date, false)}>Снять отметку за эту дату</button>
      </div>
      <p role="status">{message}</p>
      {manual && <textarea class="st-manual" rows={10} readOnly aria-label="Текст листа" value={manual} onFocus={(e) => e.currentTarget.select()} />}
      <div class="panel st-block">
        <SheetBody words={words} tasks={tasks} />
        <small>Задания собраны из готовых шаблонов, в них подставлены выбранные слова.</small>
      </div>
      {createPortal(
        <div class="st-paper" data-theme="light" aria-hidden="true">
          <h2>Слова для урока</h2>
          <p>{sheetTitle(name, date || dayKey())}</p>
          <SheetBody words={words} tasks={tasks} />
        </div>,
        document.body,
      )}
    </section>
  );
}
