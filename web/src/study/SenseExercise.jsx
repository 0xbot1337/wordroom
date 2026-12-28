// Which meaning does the word have in this sentence? The options are the other meanings of the same word, so knowing
// one translation is not enough.
import { useMemo, useRef, useState } from 'preact/hooks';
import { useHotkeys } from '../lib/hotkeys.js';
import { progress, updateItem } from '../lib/store.js';
import { Button, GlossText } from '../components/index.js';
import { posLabel } from '../lib/labels.js';
import { ExerciseFrame, Feedback, Headword, Instruction, NextBar, WordAudio, feedbackHaptic, useStepClock, useStepFocus } from './parts.jsx';
import { OptionList } from './ChoiceExercise.jsx';
import { shuffle } from './text.js';
import { nextSense, practicableSenses, senseResult } from './senses.js';

const short = (ru) => String(ru).split(';').slice(0, 2).join(';').trim();

/** Props as in ChoiceExercise; `sense`: one of practicableSenses(). onAnswer gets { correct, rating, skill: 'sense' }. */
export function SenseExercise({ item, details, sense, onAnswer, onNext, onDetails, rng = Math.random }) {
  const frame = useRef(null);
  const elapsed = useStepClock(item.key);
  const [picked, pick] = useState(null);
  useStepFocus(frame, item.key);
  const options = useMemo(() => {
    const list = practicableSenses(item, details);
    const others = shuffle(list.filter((s) => s.key !== sense.key), rng).slice(0, 3);
    return shuffle([sense, ...others], rng).map((s) => ({ key: s.key, text: short(s.ru), correct: s.key === sense.key }));
  }, [item.key, sense.key]);
  const answered = picked != null, correct = answered && options[picked].correct;
  const choose = (i) => {
    if (answered || !options[i]) return;
    pick(i);
    const ok = options[i].correct;
    feedbackHaptic(ok);
    // One unknown meaning does not make the whole word forgotten, and a choice may be a guess: «Hard» both ways.
    onAnswer?.({ correct: ok, rating: 2, skill: 'sense', sense: sense.key, ms: elapsed(), value: options[i].text });
  };
  useHotkeys({ Enter: () => { if (answered) onNext?.(); else return false; } });
  return (
    <ExerciseFrame frameRef={frame} label="Выбери значение в предложении" class="ex--sense" actions={answered && <NextBar onNext={onNext} onDetails={onDetails} />}>
      <div class="ex-card ex-card--prompt ex-card--sentence">
        <div class="ex-card__word"><Headword item={item} as="h2" focus /><WordAudio item={item} /></div>
        <GlossText as="p" class="example ex-sentence" lang="en" text={sense.ex.en} />
        {answered && sense.ex.ru && <p class="ex-examples__ru">{sense.ex.ru}</p>}
      </div>
      <Instruction>Что значит это слово здесь?</Instruction>
      <OptionList options={options} picked={picked} onPick={choose} />
      <Feedback result={answered ? { correct } : null} answer={short(sense.ru)} answerLang="ru"
        note={answered ? `${posLabel(sense.pos) || 'Значение'}: ${details.senses[sense.i]?.def || sense.ru}` : null} />
    </ExerciseFrame>
  );
}

/** Practice of all meanings on the word page: goes round until each is right, results stay with the word. */
export function SenseDrill({ item, details, onClose, rng = Math.random }) {
  const list = practicableSenses(item, details);
  const [step, setStep] = useState(() => ({ n: 1, sense: nextSense(list, progress.peek().get(item.key)), left: null }));
  const right = useRef(new Set());
  const last = useRef(null);
  if (!step.sense) {
    return <div class="card card--pad-m stack"><p>Все значения разобраны. Повтори их через несколько дней.</p><Button variant="secondary" onClick={onClose}>Закрыть</Button></div>;
  }
  const next = () => {
    const rest = list.filter((s) => !right.current.has(s.key));
    // The same sentence twice in a row checks nothing.
    const pool = rest.length > 1 ? rest.filter((s) => s.key !== last.current) : rest;
    setStep({ n: step.n + 1, sense: pool.length ? nextSense(pool, progress.peek().get(item.key)) : null });
  };
  return (
    <div class="sense-drill">
      <p class="muted">Осталось значений: {list.length - right.current.size}</p>
      <SenseExercise key={step.n} item={item} details={details} sense={step.sense} rng={rng} onNext={next}
        onAnswer={(r) => { last.current = r.sense; if (r.correct) right.current.add(r.sense); updateItem(item.collection, item.id, senseResult(r.sense, r.correct)); }} />
      <button type="button" class="ex-link" onClick={onClose}>Закончить</button>
    </div>
  );
}
