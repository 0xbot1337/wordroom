// Multiple choice: en→ru (choose the translation), ru→en (choose the word), audio→en (hear, choose).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Volume2, Snail } from 'lucide-preact';
import { useHotkeys } from '../lib/hotkeys.js';
import { play } from '../lib/speech.js';
import { settings } from '../lib/store.js';
import { OptionButton, Kbd } from '../components/index.js';
import { FitText, ExerciseFrame, Feedback, Headword, Instruction, Ipa, ItemMeta, NextBar, WordAudio, useStepClock, useStepFocus, feedbackHaptic } from './parts.jsx';
import { buildOptions, confusable, opposites } from './distractors.js';
import { allSynonyms } from './senses.js';
import { Mistake } from './Mistake.jsx';
import { mainRu, shuffle, translations } from './text.js';
import { TypeExercise } from './TypeExercise.jsx';

/**
 * Options 1–4 with key hints and DESIGN §7 states (correct fills --good-soft with a check,
 * wrong --bad-soft with one shake; the others turn disabled).
 *   <OptionList options={[{key, text, correct}]} picked={i | null} onPick={(i) => …} lang="ru" />
 */
export function OptionList({ options, picked, onPick, lang, label = 'Варианты ответа', serif = false }) {
  const answered = picked != null;
  useHotkeys({
    1: () => !answered && options[0] && onPick(0),
    2: () => !answered && options[1] && onPick(1),
    3: () => !answered && options[2] && onPick(2),
    4: () => !answered && options[3] && onPick(3),
  });
  return (
    <div class="ex-options" role="group" aria-label={label}>
      {options.map((o, i) => {
        let state = 'idle';
        if (answered) state = o.correct ? 'correct' : i === picked ? 'wrong' : 'disabled';
        return (
          <OptionButton key={o.key} index={i} state={state} lang={lang} class={serif ? 'option--word' : undefined} onClick={() => onPick(i)}>
            {o.text}
          </OptionButton>
        );
      })}
    </div>
  );
}

/** Play / slow replay controls used by audio prompts. */
export function ListenButtons({ onPlay, onSlow, big = true }) {
  return (
    <div class="ex-listen">
      <button type="button" class={big ? 'ex-listen__play' : 'btn btn--secondary btn--m'} onClick={onPlay} aria-label="Прослушать ещё раз" data-step-focus>
        <Volume2 aria-hidden="true" />
        {!big && <span class="btn__label">Ещё раз</span>}
      </button>
      <button type="button" class="btn btn--ghost btn--m ex-listen__slow" onClick={onSlow}>
        <Snail class="btn__icon" aria-hidden="true" />
        <span class="btn__label">Медленнее</span>
      </button>
      <span class="ex-listen__hint"><Kbd>Пробел</Kbd> повторить</span>
    </div>
  );
}

const fieldOf = (direction) => (direction === 'en-ru' ? 'ru' : 'en');

/**
 * Props:
 *   item: StudyItem · details: Details | null (synonyms are never offered as distractors)
 *   direction: 'en-ru' | 'ru-en' | 'audio-en'
 *   options?: [{ key, text, correct }] — ready options; otherwise built from `pool`
 *   pool?: StudyItem[] — distractor pool (same level & part of speech preferred)
 *   seen?: the learner has met the word before: its sound-alikes may be among the options
 *   autoplay: the audio prompt plays when the card opens (default true)
 *   onAnswer({ correct, ms, value }) · onNext() · onDetails?() · rng?
 * Falls back to TypeExercise when the pool gives fewer than 2 options.
 * Keys: 1–4 choose, Enter continues, Space replays the word (en→ru, audio→en).
 */
export function ChoiceExercise({ item, details, direction = 'en-ru', options: given, pool = [], onAnswer, onNext, onDetails, rng = Math.random, synonyms: extraSyn = [], seen = false, autoplay = true, avoid = null, returns }) {
  const field = fieldOf(direction);
  const audio = direction === 'audio-en';
  // The prompt shows meanings from the details too: a word with one of them would be a second right answer.
  const options = useMemo(
    () => given ?? buildOptions(item, pool, {
      field, rng, avoid, synonyms: [...allSynonyms(details), ...extraSyn],
      near: audio ? (seen ? confusable(details, { audio }) : []) : [...(seen ? confusable(details).slice(0, 1) : []), ...opposites(details).slice(0, 1)], meanings: audio ? [] : translations(item, details, Infinity),
    }),
    [item?.key, direction, given],
  );
  if (options.length < 2) {
    return <TypeExercise item={item} details={details} prompt={direction === 'audio-en' ? 'audio' : 'ru'} autoplay={autoplay} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} />;
  }
  return <ChoiceInner item={item} details={details} direction={direction} options={options} autoplay={autoplay} onAnswer={onAnswer} onNext={onNext} onDetails={onDetails} returns={returns} />;
}

function ChoiceInner({ item, details, direction, options: first, returns, autoplay = true, onAnswer, onNext, onDetails }) {
  const variants = translations(item,details);
  const [picked, setPicked] = useState(null);
  // «Попробовать ещё раз»: the same task in another order; the answer already counted stays as it was.
  const [again, retry] = useState(null);
  const options = again ?? first;
  const frame = useRef(null);
  const elapsed = useStepClock(item?.key);
  useStepFocus(frame, item?.key);
  const audio = direction === 'audio-en';
  const say = (rate) => play({ id: item.collection === 'custom' ? null : item.id, text: item.en, clip: item.audio, rate });

  // audio prompt always plays; en→ru plays when autoplay is on
  useEffect(() => {
    if ((audio && autoplay) || (autoplay && direction === 'en-ru' && settings.peek().autoplay)) say();
  }, [item?.key]);

  // «Сначала вспомнить»: the options wait until the learner has tried to recall the answer.
  const [opened, open] = useState(null);
  const waiting = settings.value.recallFirst === true && picked == null && opened !== item.key;

  const answered = picked != null;
  const result = answered ? { correct: Boolean(options[picked]?.correct) } : null;
  const pick = (i) => {
    if (answered || waiting || !options[i]) return;
    setPicked(i);
    const correct = Boolean(options[i].correct);
    feedbackHaptic(correct);
    if (!again) onAnswer?.({ correct, ms: elapsed(), value: options[i].text });
    if (autoplay && direction !== 'en-ru' && settings.peek().autoplay) say();
  };
  useHotkeys({
    Space: () => { if (audio || direction === 'en-ru' || answered) say(); },
    Enter: () => { if (answered) onNext?.(); else if (waiting) open(item.key); else return false; },
  });

  const right = options.find((o) => o.correct);
  const near = answered && !result.correct && options[picked].item?.near ? options[picked].item : null;
  const task = direction === 'en-ru' ? 'Выбери перевод' : direction === 'ru-en' ? 'Выбери английское слово' : 'Послушай и выбери слово';
  return (
    <ExerciseFrame
      frameRef={frame}
      label={task}
      class={`ex--choice ex--${direction}`}
      actions={answered && <NextBar onNext={onNext} onDetails={onDetails} />}
    >
      <div class="ex-card ex-card--prompt">
        {direction === 'en-ru' && (
          <>
            <ItemMeta item={item} />
            <div class="ex-card__word">
              <Headword item={item} as="h2" focus />
              <WordAudio item={item} />
            </div>
            <Ipa item={item} details={details} />
          </>
        )}
        {direction === 'ru-en' && (
          <>
            <ItemMeta item={item} />
            <FitText as="h2" class="ex-card__prompt-ru" text={variants[0] || mainRu(item.ru)} tabIndex={-1} data-step-focus />
            {variants.length > 1 && <p class="ex-card__more">{variants.slice(1).join('; ')}</p>}
          </>
        )}
        {audio && (
          <>
            <h2 class="visually-hidden">Послушай слово</h2>
            <ListenButtons onPlay={() => say()} onSlow={() => say(0.75)} />
            {answered && (
              <div class="ex-card__word">
                <Headword item={item} />
              </div>
            )}
          </>
        )}
      </div>
      <Instruction>{waiting ? 'Сначала вспомни ответ' : task}</Instruction>
      {waiting ? <button type="button" class="btn btn--primary btn--l btn--block" onClick={() => open(item.key)}><span class="btn__label">Показать варианты</span></button> : <OptionList
        options={options}
        picked={picked}
        onPick={pick}
        lang={direction === 'en-ru' ? undefined : 'en'}
        serif={direction !== 'en-ru'}
      />}
      <Feedback
        result={result}
        answer={right?.text}
        answerLang={direction === 'en-ru' ? 'ru' : 'en'}
        note={!answered ? null : `${item.en} — ${variants.join('; ')}${near ? `. Не путай: ${near.en} — ${near.ru}` : ''}`}
      />
      {answered && !result.correct && <Mistake item={item} details={details} chosen={near ? null : options[picked].item} returns={returns}
        onRetry={() => { retry(shuffle(options)); setPicked(null); }} />}
    </ExerciseFrame>
  );
}
