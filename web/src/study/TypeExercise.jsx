// Typed recall: write the English word from the Russian translation, the definition or audio.
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Lightbulb, Check, X, Volume2, Snail } from 'lucide-preact';
import { useHotkeys } from '../lib/hotkeys.js';
import { play } from '../lib/speech.js';
import { settings } from '../lib/store.js';
import { getSearch, peekLemma } from '../lib/data.js';
import { matchAnswer, diffChars, normalize } from '../lib/normalize.js';
import { fromRussianKeys, hasCyrillic, typoHint, withoutFront } from '../lib/keyboard.js';
import { Kbd, cx } from '../components/index.js';
import { FitText, ExerciseFrame, ItemMeta, NextBar, useStepClock, useStepFocus, feedbackHaptic, raf } from './parts.jsx';
import { glosses, hintPattern, letterCount, mainRu, translations } from './text.js';
import { definitionOf } from './IntroCard.jsx';
import { Mistake } from './Mistake.jsx';
import { allSynonyms } from './senses.js';
import { formsPattern, sentenceForms } from './cloze.js';

/** True when a wrong answer is close enough (a typo) to deserve one more try. */
export function isNearMiss(value, expected) {
  const parts = diffChars(normalize(value), normalize(expected));
  const same = parts.filter((p) => p.type === 'same').reduce((n, p) => n + p.text.length, 0);
  const off = parts.filter((p) => p.type !== 'same').reduce((n, p) => n + p.text.length, 0);
  const len = normalize(expected).length;
  return same > 0 && off <= Math.max(1, Math.floor(len / 3));
}

/** Diff that shows where the mistakes are without giving the missing letters away. */
export function maskedDiff(value, expected) {
  return diffChars(value, expected).map((p) => (p.type === 'missing' ? { type: 'missing', text: '_'.repeat(p.text.length) } : p));
}

const firstLetter = (text) => [...String(text)].find((ch) => /[\p{L}\p{N}]/u.test(ch)) ?? '';

/** Expected-answer checker for English: the headword (never split on commas) or a spelling variant. */
export const checkEnglish = (item) => (value) => matchAnswer(value, [item.en], item.variants || [])
  || (withoutFront(value, item.en) != null && matchAnswer(withoutFront(value, item.en), [item.en], item.variants || []));

// A reading of Russian keys that can be a word; «судьба» gives «celm,f» and stays a Russian word.
const LETTERS = /^[a-z][a-z' -]*$/i;

const CONTENT_POS = new Set(['noun', 'verb', 'adjective', 'adverb', 'adj', 'adv']);

/**
 * RU→EN: is `value` another good translation of the prompt? The learner who writes «large» for «большой» knows
 * the meaning, so it is not a mistake: they are asked for the word of this card. A synonym from the dictionary
 * (content words only: lists of prepositions are too loose), or a pool or dictionary word with the same translation:
 * «fate» for destiny, «судьба».
 */
export function closeInMeaning(item, details, pool = [], extra = []) {
  const own = new Set(glosses(item.ru).map(normalize));
  const synonyms = CONTENT_POS.has(item.pos) ? new Set([...allSynonyms(details), ...extra].map(normalize)) : new Set();
  const expected = normalize(item.en);
  return (value) => {
    const v = normalize(value);
    if (!v || v === expected) return false;
    if (synonyms.has(v)) return true;
    const row = CONTENT_POS.has(item.pos) ? peekLemma(v) : null;
    if (row && normalize(row.en) !== expected && row.pos === item.pos && glosses(row.ru).some((g) => own.has(normalize(g)))) return true;
    return pool.some((it) => normalize(it.en) === v && it.pos === item.pos && own.has(normalize(mainRu(it.ru))));
  };
}

/**
 * Input + «Проверить» with the retry rules (shared by Type, Sentence and Listen exercises):
 *   1. right → result { correct: true, hinted }
 *   1a. another word with this meaning (`fits`) → a note with the first letter, the try does not count
 *   2. a near miss (typo) → letter diff with the wrong letters marked and the missing ones as «_»,
 *      one more try; right then → { correct: true, retried: true }
 *   3. otherwise → the answer and a full diff are shown; result { correct: false } is reported and
 *      the learner retypes the answer once before «Дальше» (or skips).
 * Hints («Подсказка») reveal one more letter each time and make the result `hinted`.
 *
 * Props: expected (shown answer), accept(value) → bool, onResult(result), onNext, onDetails,
 *   label (visible), placeholder, lang, allowHint, hintText (extra line, e.g. split gaps), resetKey,
 *   onDone (called when «Дальше» becomes available), after (node shown when done),
 *   speak (plays the answer after a right English answer; default: play by text).
 */
export function TypedAnswer({
  expected, accept, onResult, onNext, onDetails, label = 'Напиши по-английски', placeholder = 'Ответ',
  lang = 'en', allowHint = true, hintText, resetKey, after, elapsed, autoFocus = true, speak, autoplay = true, fits = null, forms = [],
}) {
  const inputId = `ta-${useId()}`;
  const [value, setValue] = useState('');
  const [phase, setPhase] = useState('input'); // input | retry | reveal | done
  const [hints, setHints] = useState(0);
  const [attempt, setAttempt] = useState(''); // last wrong attempt
  const [result, setResult] = useState(null);
  const [mismatch, setMismatch] = useState(false);
  const [other, setOther] = useState(''); // a word that fits the meaning but is not the one of this card
  const ref = useRef(null);
  const keyRef = useRef(resetKey);

  // Reset only when the task changes; effects run after paint, so resetting on mount could wipe
  // an answer typed (or a hint taken) in the first frame.
  useEffect(() => {
    if (keyRef.current === resetKey) return;
    keyRef.current = resetKey;
    setValue('');
    setPhase('input');
    setHints(0);
    setAttempt('');
    setResult(null);
    setMismatch(false);
    setOther('');
  }, [resetKey]);

  const focusInput = () => raf(() => ref.current?.focus({ preventScroll: true }));
  const maxHints = Math.max(0, letterCount(expected) - 1);

  const finish = (r) => {
    setResult(r);
    feedbackHaptic(r.correct);
    onResult?.({ ...r, ms: elapsed?.() ?? 0 });
  };

  const submit = (e) => {
    e?.preventDefault();
    if (phase === 'done') { onNext?.(); return; }
    const raw = value.trim();
    if (!raw) return;
    // Typed with the Russian layout on: the keys are read as English letters.
    const read = hasCyrillic(expected) ? null : fromRussianKeys(raw);
    const v = read && LETTERS.test(read) ? read : raw;
    if (phase === 'reveal') {
      if (accept(v)) { setPhase('done'); setMismatch(false); }
      else { setMismatch(true); focusInput(); }
      return;
    }
    if (accept(v)) {
      finish({ correct: true, hinted: hints > 0, retried: phase === 'retry', value: v });
      setPhase('done');
      // speak: the caller plays the word with its id and clip (no audio.json lookup, works offline).
      if (autoplay && settings.peek().autoplay && lang === 'en') (speak ? speak() : play({ text: expected }));
      return;
    }
    if (fits?.(v) && normalize(v) !== normalize(other)) {
      setOther(v);
      setValue('');
      focusInput();
      return;
    }
    setOther('');
    setAttempt(v);
    if (phase === 'input' && (isNearMiss(v, expected) || typoHint(v, expected, forms))) {
      if (v !== raw) setValue(v);
      setPhase('retry');
      focusInput();
      return;
    }
    finish({ correct: false, hinted: hints > 0, retried: phase === 'retry', value: v });
    setPhase('reveal');
    setValue('');
    focusInput();
  };

  const giveUp = () => {
    if (phase !== 'input' && phase !== 'retry') return;
    setAttempt(value.trim());
    finish({ correct: false, hinted: hints > 0, retried: phase === 'retry', value: value.trim(), revealed: true });
    setPhase('reveal');
    setValue('');
    focusInput();
  };

  const hint = () => {
    if (hints >= maxHints || phase === 'reveal' || phase === 'done') return;
    setHints((h) => h + 1);
    focusInput();
  };

  useHotkeys({ Enter: () => { if (phase === 'done') onNext?.(); else return false; } });

  const done = phase === 'done';
  const keys = !done && !hasCyrillic(expected) ? fromRussianKeys(value.trim()) : null;
  const tip = phase === 'retry' ? typoHint(attempt, expected, forms) : null;
  const labelText = phase === 'reveal' ? 'Напиши правильный ответ, чтобы запомнить' : phase === 'retry' ? 'Почти. Исправь ошибку и проверь ещё раз' : label;
  const pattern = hints > 0 ? hintPattern(expected, hints) : '';

  return (
    <div class={cx('typed', `typed--${phase}`, result && (result.correct ? 'is-correct' : 'is-wrong'))}>
      <form class="typed__form" onSubmit={submit} autoComplete="off">
        <label class="typed__label" for={inputId}>{labelText}</label>
        {hintText && phase !== 'done' && <p class="typed__note">{hintText}</p>}
        {pattern && phase !== 'done' && phase !== 'reveal' && (
          <p class="typed__pattern" lang={lang} aria-label={`Подсказка: ${pattern.replace(/_/g, ' пропуск ')}`}>{pattern}</p>
        )}
        <div class="typed__row">
          <input
            ref={ref}
            id={inputId}
            class={cx('input', 'input--l', 'typed__input', done && result?.correct && 'is-good', mismatch && 'is-bad')}
            lang={lang}
            value={done && result?.correct ? result.value : value}
            placeholder={placeholder}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellcheck={false}
            enterKeyHint={done ? 'next' : 'done'}
            readOnly={done}
            aria-invalid={mismatch ? 'true' : undefined}
            data-step-focus={autoFocus || undefined}
            onInput={(e) => { setValue(e.currentTarget.value); if (mismatch) setMismatch(false); }}
          />
          {!done && (
            <button type="submit" class="btn btn--primary btn--l typed__check" disabled={!value.trim()}>
              <span class="btn__label">{phase === 'reveal' ? 'Готово' : 'Проверить'}</span>
            </button>
          )}
        </div>
        {keys && LETTERS.test(keys) && <p class="typed__note" role="status">Включена русская раскладка. Ответ прочитается так: <span class="word" lang={lang}>{keys}</span></p>}
        {!done && (
          <div class="typed__tools">
            {allowHint && (phase === 'input' || phase === 'retry') && (
              <button type="button" class="btn btn--ghost btn--m" onClick={hint} disabled={hints >= maxHints}>
                <Lightbulb class="btn__icon" aria-hidden="true" />
                <span class="btn__label">{hints ? 'Ещё буква' : 'Подсказка'}</span>
              </button>
            )}
            {(phase === 'input' || phase === 'retry') && (
              <button type="button" class="btn btn--ghost btn--m" onClick={giveUp}>
                <span class="btn__label">Не знаю</span>
              </button>
            )}
            {phase === 'reveal' && (
              <button type="button" class="btn btn--ghost btn--m" onClick={() => { setPhase('done'); setMismatch(false); }}>
                <span class="btn__label">Пропустить</span>
              </button>
            )}
          </div>
        )}
      </form>

      <div class="ex-feedback" role="status" aria-live="polite" aria-atomic="true">
        {other && (phase === 'input' || phase === 'retry') && (
          <p class="ex-feedback__note">
            <span class="word" lang="en">{other}</span> близко по смыслу. На этой карточке другое слово: первая буква «{firstLetter(expected)}», всего букв {letterCount(expected)}.
          </p>
        )}
        {phase === 'retry' && !other && (
          <div class="typed__diff-wrap">
            <p class="typed__diff" lang={lang} aria-label={`Ты написал: ${attempt}. Есть ошибка.`}>
              {maskedDiff(attempt, expected).map((p, i) => <span key={i} class={`diff diff--${p.type}`}>{p.text}</span>)}
            </p>
            {tip && <p class="ex-feedback__note typed__tip">{tip.text}</p>}
            <p class="ex-feedback__note">Зачёркнутые буквы лишние, «_» — пропущенные.</p>
          </div>
        )}
        {(phase === 'reveal' || (done && result && !result.correct)) && (
          <div class="ex-feedback__line ex-feedback__line--bad typed__reveal">
            <X aria-hidden="true" />
            <div>
              <p>Правильно: <span class="word ex-feedback__answer" lang={lang}>{expected}</span></p>
              {attempt && (
                <p class="typed__diff" lang={lang} aria-label={`Ты написал: ${attempt}`}>
                  {diffChars(attempt, expected).map((p, i) => <span key={i} class={`diff diff--${p.type}`}>{p.text}</span>)}
                </p>
              )}
              {mismatch && <p class="typed__mismatch">Не совпадает с ответом. Посмотри на него ещё раз.</p>}
            </div>
          </div>
        )}
        {done && result?.correct && (
          <p class="ex-feedback__line ex-feedback__line--good">
            <Check aria-hidden="true" />
            <span>{result.retried ? 'Верно со второй попытки' : result.hinted ? 'Верно, с подсказкой' : 'Верно'}</span>
          </p>
        )}
      </div>
      {done && after}
      {done && <div class="typed__next"><NextBar onNext={onNext} onDetails={onDetails} /></div>}
    </div>
  );
}

/** Definition with the headword (any form) blanked, so it does not give the answer away. */
export function maskedDefinition(item, details) {
  const def = definitionOf(item, details);
  if (!def) return '';
  const re = formsPattern(sentenceForms(item, details));
  if (!re) return def;
  return def.replace(new RegExp(re.source, 'giu'), '___');
}

/**
 * Props:
 *   item, details · pool, synonyms (for «близко по смыслу», see closeInMeaning)
 *   prompt: 'ru' (translation; definition as a clue) | 'def' (definition only) | 'audio' (dictation)
 *   allowHint: letter hints (default true; Spelling practice turns them off)
 *   onAnswer({ correct, hinted, retried, ms, value }) · onNext() · onDetails?()
 * Keys: Enter checks / continues; Space replays audio when focus is outside the input.
 */
export function TypeExercise({ item, details, pool = [], synonyms = [], prompt = 'ru', allowHint = true, onAnswer, onNext, onDetails, autoplay = true, returns = false }) {
  const [missed, miss] = useState(false);
  const frame = useRef(null);
  const elapsed = useStepClock(item?.key);
  useStepFocus(frame, item?.key);
  const audio = prompt === 'audio';
  const [told, tell] = useState(null);
  const say = (rate) => play({ id: item.collection === 'custom' ? null : item.id, text: item.en, clip: item.audio, rate });
  useEffect(() => { if (audio && autoplay) say(); }, [item?.key]);
  useHotkeys({ Space: () => { if (audio) say(); else return false; } });

  const variants = translations(item,details);
  const def = maskedDefinition(item, details);
  const template = item.en.includes('...') || item.en.includes('…');
  const label = audio ? 'Напиши, что услышал' : 'Напиши по-английски';
  return (
    <ExerciseFrame frameRef={frame} label={audio ? 'Диктант' : 'Напиши слово по-английски'} class={`ex--type ex--type-${prompt}`}>
      <div class="ex-card ex-card--prompt">
        {!audio && <ItemMeta item={item} />}
        {prompt === 'ru' && (
          <>
            <FitText as="h2" class="ex-card__prompt-ru" text={variants[0] || mainRu(item.ru)} />
            {variants.length > 1 && <p class="ex-card__more">{variants.slice(1).join('; ')}</p>}
            {def && (settings.value.recallFirst && told !== item.key
              ? <button type="button" class="ex-link" onClick={() => tell(item.key)}>Показать определение</button>
              : <p class="ex-card__def" lang="en">{def}</p>)}
          </>
        )}
        {prompt === 'def' && <h2 class="ex-card__prompt-def" lang="en">{def || mainRu(item.ru)}</h2>}
        {audio && (
          <>
            <h2 class="visually-hidden">Диктант: послушай слово</h2>
            <div class="ex-listen">
              <button type="button" class="ex-listen__play" onClick={() => say()} aria-label="Прослушать ещё раз">
                <Volume2 aria-hidden="true" />
              </button>
              <button type="button" class="btn btn--ghost btn--m ex-listen__slow" onClick={() => say(0.75)}>
                <Snail class="btn__icon" aria-hidden="true" />
                <span class="btn__label">Медленнее</span>
              </button>
            </div>
          </>
        )}
      </div>
      <TypedAnswer
        resetKey={item.key}
        expected={item.en}
        autoplay={autoplay}
        speak={() => say()}
        accept={checkEnglish(item)}
        fits={prompt === 'ru' ? closeInMeaning({ ...item, ru: variants.join('; ') || item.ru }, details, pool, synonyms) : null}
        onResult={(r) => { miss(!r.correct); onAnswer?.(r); }}
        onNext={onNext}
        onDetails={onDetails}
        label={label}
        placeholder={audio ? 'Слово по-английски' : 'Слово'}
        allowHint={allowHint}
        hintText={template ? 'Напиши английский шаблон; на месте переменных частей оставь многоточие (...).' : null}
        elapsed={elapsed}
        after={<><p class="ex-feedback__note"><span class="word" lang="en">{item.en}</span> — {variants.join("; ")}</p>{missed && <Mistake item={item} details={details} returns={returns} />}</>}
      />
      {audio && <p class="ex__task ex__task--keys"><Kbd>Пробел</Kbd> повторить, когда курсор не в поле ввода</p>}
    </ExerciseFrame>
  );
}
