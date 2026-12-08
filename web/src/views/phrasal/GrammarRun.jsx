// «Грамматика»: separability drill for phrasal verbs (the old «Разделяемость» choices:
// Разделяемый / Неразделяемый / Без прямого дополнения / Зависит от значения).
// Runs in session mode. Answers are not scheduled in FSRS: this drill trains word order,
// not the meaning, so the vocabulary schedule stays untouched.
import { useEffect, useRef, useState } from 'preact/hooks';
import { RotateCcw, Check, X } from 'lucide-preact';
import { useHotkeys } from '../../lib/hotkeys.js';
import { useSessionMode } from '../../lib/router.js';
import { stop as stopSpeech } from '../../lib/speech.js';
import { formatNumber } from '../../lib/labels.js';
import { SessionBar, ConfirmDialog, Button, EmptyState } from '../../components/index.js';
import { OptionList } from '../../study/index.js';
import { ExerciseFrame, Instruction, Feedback, NextBar, Headword, WordAudio, useStepFocus, feedbackHaptic } from '../../study/parts.jsx';
import { GRAMMAR_CHOICES, grammarLabel } from './model.js';

/**
 * Props:
 *   questions — grammarQuestions() output
 *   title — «Грамматика: UP»
 *   onExit() — leave (back to the group page)
 *   onRestart(questions?) — new round: all (no arg) or the given subset (mistakes)
 */
export function GrammarRun({ questions, title, onExit, onRestart, rng = Math.random }) {
  useSessionMode(true);
  const [ix, setIx] = useState(0);
  const [picked, setPicked] = useState(null);
  const [results, setResults] = useState([]); // [{ q, correct, chosen }]
  const [confirm, setConfirm] = useState(false);
  const frame = useRef(null);
  const done = ix >= questions.length;
  const q = done ? null : questions[ix];

  useStepFocus(frame, ix);
  useEffect(() => () => stopSpeech(), []);

  const options = GRAMMAR_CHOICES.map((c) => ({ key: c.value, text: c.label, correct: q ? c.value === q.answer : false }));

  const pick = (i) => {
    if (!q || picked != null) return;
    const correct = options[i].correct;
    setPicked(i);
    setResults((r) => [...r, { q, correct, chosen: options[i].key }]);
    feedbackHaptic(correct);
  };
  const next = () => {
    if (picked == null) return;
    stopSpeech();
    setPicked(null);
    setIx((n) => n + 1);
  };
  const requestClose = () => {
    if (!done && results.length > 0) setConfirm(true);
    else onExit();
  };

  useHotkeys({
    Escape: { handler: () => { if (!confirm) requestClose(); }, allowInInput: true },
    Enter: () => { if (picked != null) next(); },
  });

  const answered = picked != null;
  const last = answered ? results[results.length - 1] : null;

  return (
    <div class="session study-session grammar-run">
      <SessionBar done={Math.min(results.length, questions.length)} total={questions.length} onClose={requestClose} closeLabel={done ? 'Закрыть' : 'Закончить упражнение'} label="Прогресс упражнения" />
      <div class="study-stage">
        <h1 class="visually-hidden">{title}</h1>
        {questions.length === 0 && (
          <EmptyState title="Здесь нечего проверять" text="У глаголов этой группы нет пометок о порядке слов. Выбери другую группу." action={<Button onClick={onExit}>Вернуться к группе</Button>} />
        )}
        {q && (
          <ExerciseFrame
            key={q.key}
            frameRef={frame}
            label="Порядок слов"
            class="grammar-ex"
            actions={answered ? <NextBar onNext={next} /> : null}
          >
            <Instruction>Можно ли поставить дополнение между глаголом и частицей?</Instruction>
            <div class="ex-card grammar-ex__card">
              <div class="grammar-ex__word">
                <Headword item={q.item} focus />
                <WordAudio item={q.item} size="m" />
              </div>
              <p class="grammar-ex__ru">{q.item.ru}</p>
              {q.item.ex && (
                <p class="example grammar-ex__example" lang="en">{q.item.ex}</p>
              )}
            </div>
            <OptionList options={options} picked={picked} onPick={pick} lang="ru" label="Как ведёт себя глагол" />
            <Feedback result={last} answer={answered && !last.correct ? grammarLabel(q.answer) : null} answerLang="ru" />
            {answered && (
              <div class="grammar-ex__explain">
                <p><span class="grammar-ex__label">Порядок слов.</span> {q.structure}</p>
                {q.particle && <p><span class="grammar-ex__label">Что даёт частица.</span> {q.particle}</p>}
              </div>
            )}
          </ExerciseFrame>
        )}
        {done && questions.length > 0 && (
          <GrammarSummary results={results} title={title} onExit={onExit} onRestart={onRestart} rng={rng} />
        )}
      </div>
      <ConfirmDialog
        open={confirm}
        title="Закончить упражнение?"
        text={`Отвечено ${results.length} из ${questions.length}. Результат этого упражнения не сохраняется в расписании повторений.`}
        confirmLabel="Закончить"
        cancelLabel="Продолжить"
        onConfirm={() => { setConfirm(false); onExit(); }}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}

function GrammarSummary({ results, title, onExit, onRestart }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  const correct = results.filter((r) => r.correct).length;
  const wrong = results.filter((r) => !r.correct);
  const pct = results.length ? Math.round((correct / results.length) * 100) : 0;
  return (
    <section class="grammar-sum" aria-labelledby="grammar-sum-title">
      <h2 id="grammar-sum-title" ref={ref} tabIndex={-1} class="grammar-sum__title">{title}: готово</h2>
      <p class="grammar-sum__score">
        Верно {formatNumber(correct)} из {formatNumber(results.length)}, {pct}%
      </p>
      {wrong.length > 0 ? (
        <div class="grammar-sum__mistakes">
          <h3>Разбери ошибки</h3>
          <ul class="grammar-sum__list">
            {wrong.map((r) => (
              <li key={r.q.key}>
                <p class="grammar-sum__head">
                  <span class="word" lang="en">{r.q.item.en}</span>
                  <span class="grammar-sum__answer"><Check aria-hidden="true" /> {grammarLabel(r.q.answer)}</span>
                  <span class="grammar-sum__chosen"><X aria-hidden="true" /> <span class="visually-hidden">твой ответ: </span>{grammarLabel(r.chosen)}</span>
                </p>
                <p class="grammar-sum__note">{r.q.structure}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p class="muted">Ошибок нет. Порядок слов в этой группе ты знаешь.</p>
      )}
      <div class="grammar-sum__actions">
        {wrong.length > 0 && (
          <Button size="l" icon={RotateCcw} onClick={() => onRestart(wrong.map((r) => r.q))}>
            Повторить ошибки
          </Button>
        )}
        <Button size="l" variant={wrong.length ? 'secondary' : 'primary'} onClick={() => onRestart()}>Ещё раз</Button>
        <Button size="l" variant="ghost" onClick={onExit}>Вернуться к группе</Button>
      </div>
    </section>
  );
}
