// Gap-fill: an example sentence with the headword (any form) blanked; type the missing part.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { matchAnswer } from '../lib/normalize.js';
import { Eye } from 'lucide-preact';
import { settings } from '../lib/store.js';
import { AudioButton, Button } from '../components/index.js';
import { ExerciseFrame, ItemMeta, useStepClock, useStepFocus } from './parts.jsx';
import { getSearch } from '../lib/data.js';
import { TypedAnswer, closeInMeaning } from './TypeExercise.jsx';
import { buildCloze, fallbackCloze, filledSegments, sentenceForms } from './cloze.js';
import { mainRu } from './text.js';
import { Mistake } from './Mistake.jsx';

/** The sentence with gaps (before answering) or with the answer filled in. */
export function ClozeSentence({ cloze, filled = false, hidden = false, class: className }) {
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
          {!hidden && p}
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
 *   item, details · pool, synonyms (for «близко по смыслу», see closeInMeaning)
 *   rotate?: 'YYYY-MM-DD' — rotate the sample daily (review sessions)
 *   cloze?: ready exercise (otherwise built with buildCloze; a plain fallback sentence when none)
 *   allowHint, onAnswer({ correct, hinted, retried, ms, value }), onNext(), onDetails?()
 * The exact form from the sentence is the answer (old app rule); checking uses normalize().
 */
export function SentenceExercise({ autoplay = true, item, details, pool = [], synonyms = [], rotate = null, cloze: given, allowHint = true, onAnswer, onNext, onDetails, returns }) {
  const [missed, miss] = useState(false);
  const frame = useRef(null);
  const elapsed = useStepClock(item?.key);
  useStepFocus(frame, item?.key);
  const cloze = useMemo(() => given ?? buildCloze(item, { details, rotate }) ?? fallbackCloze(item), [item?.key, given]);
  useEffect(() => { getSearch().catch(() => {}); }, []); // closeInMeaning looks synonyms up in it
  // The clue names the meaning the sentence has: «внедрять», not «инструмент», for implement as a verb.
  const sense = item.sentenceHint ? null : cloze.sense;
  const hint = item.sentenceHint || sense?.ru || mainRu(item.ru);
  const shown = sense && sense.pos !== item.pos ? { ...item, pos: sense.pos, posLabel: null } : item;
  const fits = useMemo(() => closeInMeaning({ ...item, ru: hint, pos: shown.pos }, details, pool, synonyms), [item?.key, hint, details, pool]);
  // «Скрывать предложение»: first recall the whole phrase from its translation, then the sentence can be opened.
  const [opened, open] = useState(null), [told, tell] = useState(null);
  const hidden = settings.value.hideSentence === true && opened !== item.key;
  const split = cloze.parts.length > 2;
  const sample = cloze.sample ?? {};
  return (
    <ExerciseFrame frameRef={frame} label="Вставь пропущенное слово" class="ex--sentence">
      <div class="ex-card ex-card--prompt ex-card--sentence">
        <ItemMeta item={shown} />
        <h2 class="visually-hidden">Предложение с пропуском</h2>
        <ClozeSentence cloze={cloze} hidden={hidden} />
        {hidden && (
          <>
            {sample.ru && <p class="ex-examples__ru">{sample.ru}</p>}
            <p class="ex__task">Вспомни всю фразу по-английски, потом впиши пропущенное.</p>
            <Button variant="secondary" icon={Eye} onClick={() => open(item.key)}>Показать предложение</Button>
          </>
        )}
        {settings.value.recallFirst && told !== item.key
          ? <button type="button" class="ex-link" onClick={() => tell(item.key)}>Показать значение</button>
          : <p class="ex-card__clue"><span class="muted">Значение:</span> {hint}</p>}
      </div>
      <TypedAnswer autoplay={autoplay}
        resetKey={item.key}
        expected={cloze.answer}
        accept={(v) => matchAnswer(v, [cloze.answer])}
        fits={split ? null : fits}
        forms={split ? [] : [item.en, ...sentenceForms(item, details)]}
        onResult={(r) => { miss(!r.correct); onAnswer?.(r); }}
        onNext={onNext}
        onDetails={onDetails}
        label={split ? 'Впиши пропущенные части' : 'Впиши пропущенное слово'}
        placeholder={split ? 'Обе части' : 'Слово'}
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
            <p class="ex-feedback__note"><span class="word" lang="en">{item.en}</span> — {hint}</p>
            {missed && <Mistake item={item} details={details} example={false} returns={returns} />}
          </div>
        }
      />
    </ExerciseFrame>
  );
}
