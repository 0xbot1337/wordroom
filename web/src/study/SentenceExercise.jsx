// Gap-fill: an example sentence with the headword (any form) blanked; type the missing part.
import { useMemo, useRef } from 'preact/hooks';
import { matchAnswer } from '../lib/normalize.js';
import { AudioButton } from '../components/index.js';
import { ExerciseFrame, ItemMeta, useStepClock, useStepFocus } from './parts.jsx';
import { TypedAnswer } from './TypeExercise.jsx';
import { buildCloze, fallbackCloze, filledSegments } from './cloze.js';
import { mainRu } from './text.js';

/** The sentence with gaps (before answering) or with the answer filled in. */
export function ClozeSentence({ cloze, filled = false, class: className }) {
  if (!cloze) return null;
  if (filled) {
    return (
      <p class={`example ex-sentence ${className ?? ''}`} lang="en">
        {filledSegments(cloze).map((s, i) => (s.gap ? <mark key={i} class="ex-gap ex-gap--filled">{s.text}</mark> : <span key={i}>{s.text}</span>))}
      </p>
    );
  }
  const gaps = cloze.parts.length - 1;
  const width = Math.max(4, Math.min(14, Math.round(String(cloze.answer).length / Math.max(1, gaps)) + 1));
  return (
    <p class={`example ex-sentence ${className ?? ''}`} lang="en">
      {cloze.parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < gaps && (
            <span class="ex-gap" style={{ '--gap-ch': width }} role="img" aria-label={gaps > 1 ? `пропуск ${i + 1}` : 'пропуск'} />
          )}
        </span>
      ))}
    </p>
  );
}

/**
 * Props:
 *   item, details, notes (the learner's notes: personalExample is the first candidate)
 *   rotate?: 'YYYY-MM-DD' — rotate the sample daily (review sessions)
 *   cloze?: ready exercise (otherwise built with buildCloze; a plain fallback sentence when none)
 *   allowHint, onAnswer({ correct, hinted, retried, ms, value }), onNext(), onDetails?()
 * The exact form from the sentence is the answer (old app rule); checking uses normalize().
 */
export function SentenceExercise({ autoplay = true, item, details, notes = null, rotate = null, cloze: given, allowHint = true, onAnswer, onNext, onDetails }) {
  const frame = useRef(null);
  const elapsed = useStepClock(item?.key);
  useStepFocus(frame, item?.key);
  const cloze = useMemo(() => given ?? buildCloze(item, { details, notes, rotate }) ?? fallbackCloze(item), [item?.key, given]);
  const hint = item.sentenceHint || mainRu(item.ru);
  const split = cloze.parts.length > 2;
  const sample = cloze.sample ?? {};
  return (
    <ExerciseFrame frameRef={frame} label="Вставь пропущенное слово" class="ex--sentence">
      <div class="ex-card ex-card--prompt ex-card--sentence">
        <ItemMeta item={item} />
        <h2 class="visually-hidden">Предложение с пропуском</h2>
        <ClozeSentence cloze={cloze} />
        <p class="ex-card__clue"><span class="muted">Значение:</span> {hint}</p>
      </div>
      <TypedAnswer autoplay={autoplay}
        resetKey={item.key}
        expected={cloze.answer}
        accept={(v) => matchAnswer(v, [cloze.answer])}
        onResult={onAnswer}
        onNext={onNext}
        onDetails={onDetails}
        label={split ? 'Впиши пропущенные части' : 'Впиши пропущенное слово'}
        placeholder={split ? 'Обе части через пробел' : 'Слово из предложения'}
        allowHint={allowHint}
        hintText={split ? 'Введи пропущенные части по порядку через пробел.' : null}
        elapsed={elapsed}
        after={
          <div class="ex-after">
            <div class="ex-examples__row">
              <ClozeSentence cloze={cloze} filled />
              <AudioButton kind="sentence" text={sample.en ?? ''} size="s" />
            </div>
            {sample.ru && <p class="ex-examples__ru">{sample.ru}</p>}
            <p class="ex-feedback__note"><span class="word" lang="en">{item.en}</span> — {mainRu(item.ru)}</p>
          </div>
        }
      />
    </ExerciseFrame>
  );
}
