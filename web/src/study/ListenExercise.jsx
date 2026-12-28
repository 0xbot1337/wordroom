// Listening: hear a word and choose it, write it (dictation), or hear an example sentence and
// choose its translation / fill the missing word.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useHotkeys } from '../lib/hotkeys.js';
import { playSentence } from '../lib/speech.js';
import { matchAnswer } from '../lib/normalize.js';
import { ChoiceExercise, ListenButtons, OptionList } from './ChoiceExercise.jsx';
import { TypeExercise, TypedAnswer } from './TypeExercise.jsx';
import { ClozeSentence } from './SentenceExercise.jsx';
import { ExerciseFrame, Feedback, Instruction, NextBar, useStepClock, useStepFocus, feedbackHaptic } from './parts.jsx';
import { buildCloze } from './cloze.js';
import { buildSentenceOptions } from './distractors.js';
import { translations } from './text.js';

/**
 * The sentence a «sentence» listening card uses: { en, ru, cloze } or null.
 * Prefers a sentence with a Russian translation; the gap is made in that same sentence.
 */
export function listeningSentence(item, details) {
  const examples = details?.examples ?? item.examples ?? [];
  const withRu = item.ex && item.exRu ? { en: item.ex, ru: item.exRu } : examples.find((e) => e.en && e.ru) ?? null;
  const cloze = buildCloze(item, { details });
  if (withRu) {
    const same = cloze && cloze.sample.en === withRu.en
      ? cloze
      : buildCloze(
        { ...item, ex: withRu.en, exRu: withRu.ru, examples: [], sentenceParts: item.ex === withRu.en ? item.sentenceParts : null },
        { details: details ? { ...details, examples: [] } : null },
      );
    return { en: withRu.en, ru: withRu.ru, cloze: same };
  }
  if (cloze) return { en: cloze.sample.en, ru: cloze.sample.ru ?? '', cloze };
  return null;
}

/**
 * Props:
 *   item, details, pool (StudyItems for distractors)
 *   mode: 'choose' (hear the word → choose it) | 'dictation' (hear → type) | 'sentence'
 *   task (sentence mode): 'translate' (choose the Russian translation) | 'gap' (fill the word) | 'auto'
 *   autoplay: play the clip when the card opens (default true; off → the learner presses «Слушать»)
 *   onAnswer(result) · onNext() · onDetails?() · rng?
 * Replay button, «Медленнее» (0.75×) and Space replay in every mode.
 */
export function ListenExercise({ item, details, pool = [], mode = 'choose', task = 'auto', onAnswer, onNext, onDetails, rng = Math.random, allowHint = true, seen = false, autoplay = true, avoid = null, returns = false }) {
  if (mode === 'dictation') {
    return <TypeExercise item={item} details={details} prompt="audio" returns={returns} allowHint={allowHint} autoplay={autoplay} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} />;
  }
  if (mode === 'sentence') {
    return <SentenceListen item={item} details={details} pool={pool} task={task} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} rng={rng} allowHint={allowHint} autoplay={autoplay} />;
  }
  return <ChoiceExercise item={item} details={details} direction="audio-en" pool={pool} avoid={avoid} returns={returns} seen={seen} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} rng={rng} autoplay={autoplay} />;
}

function SentenceListen({ item, details, pool, task, onAnswer, onNext, onDetails, rng, allowHint, autoplay }) {
  const s = useMemo(() => listeningSentence(item, details), [item?.key]);
  const options = useMemo(() => (s?.ru ? buildSentenceOptions(item, pool, { translation: s.ru, rng }) : []), [item?.key, s]);
  const mode = task === 'gap' || (task === 'auto' && options.length < 2) || !s?.ru ? 'gap' : 'translate';
  if (!s || (mode === 'gap' && !s.cloze)) {
    // Nothing to listen to in a sentence: fall back to the word itself.
    return <ChoiceExercise item={item} details={details} direction="audio-en" pool={pool} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} rng={rng} autoplay={autoplay} />;
  }
  return <SentenceListenInner key={item.key} item={item} s={s} options={options} mode={mode} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} allowHint={allowHint} autoplay={autoplay} />;
}

function SentenceListenInner({ item, s, options, mode, onAnswer, onNext, onDetails, allowHint, autoplay = true }) {
  const frame = useRef(null);
  const elapsed = useStepClock(item?.key);
  useStepFocus(frame, item?.key);
  const [picked, setPicked] = useState(null);
  const say = (rate) => playSentence(s.en, { rate, key: `s:${s.en}` });
  useEffect(() => { if (autoplay) say(); }, [item?.key]);
  useHotkeys({
    Space: () => { say(); },
    Enter: () => { if (picked != null) onNext?.(); else return false; },
  });

  if (mode === 'translate') {
    const answered = picked != null;
    const pick = (i) => {
      if (answered) return;
      setPicked(i);
      const correct = Boolean(options[i]?.correct);
      feedbackHaptic(correct);
      onAnswer?.({ correct, ms: elapsed(), value: options[i]?.text });
    };
    return (
      <ExerciseFrame frameRef={frame} label="Послушай предложение и выбери перевод" class="ex--listen-sentence" actions={answered && <NextBar onNext={onNext} onDetails={onDetails} />}>
        <div class="ex-card ex-card--prompt">
          <h2 class="visually-hidden">Послушай предложение</h2>
          <ListenButtons onPlay={() => say()} onSlow={() => say(0.75)} />
          {answered && <p class="example ex-sentence" lang="en">{s.en}</p>}
        </div>
        <Instruction>Выбери перевод предложения</Instruction>
        <OptionList options={options} picked={picked} onPick={pick} />
        <Feedback result={answered ? { correct: Boolean(options[picked]?.correct) } : null} answer={s.ru} answerLang="ru" note={answered ? `${item.en} — ${translations(item).join('; ')}` : null} />
      </ExerciseFrame>
    );
  }

  return (
    <ExerciseFrame frameRef={frame} label="Послушай предложение и впиши слово" class="ex--listen-gap">
      <div class="ex-card ex-card--prompt ex-card--sentence">
        <h2 class="visually-hidden">Послушай предложение и впиши пропущенное слово</h2>
        <ListenButtons onPlay={() => say()} onSlow={() => say(0.75)} big={false} />
        <ClozeSentence cloze={s.cloze} />
      </div>
      <TypedAnswer
        resetKey={item.key}
        expected={s.cloze.answer}
        accept={(v) => matchAnswer(v, [s.cloze.answer])}
        onResult={onAnswer}
        onNext={onNext}
        onDetails={onDetails}
        label="Впиши слово, которое услышал"
        placeholder="Слово"
        allowHint={allowHint}
        elapsed={elapsed}
        after={
          <div class="ex-after">
            <ClozeSentence cloze={s.cloze} filled />
            {s.ru && <p class="ex-examples__ru">{s.ru}</p>}
          </div>
        }
      />
    </ExerciseFrame>
  );
}
