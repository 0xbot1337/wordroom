// Flashcard with self-rating (ARCHITECTURE §4: flashcards let the learner pick 1–4).
import { useMemo, useRef, useState } from 'preact/hooks';
import { useHotkeys } from '../lib/hotkeys.js';
import { settings } from '../lib/store.js';
import { play } from '../lib/speech.js';
import { previewIntervals } from '../lib/srs.js';
import { RATINGS } from '../lib/labels.js';
import { StudyCard, Kbd, AudioButton, cx } from '../components/index.js';
import { FitText, ExerciseFrame, Headword, Ipa, ItemMeta, WordAudio, useStepClock, useStepFocus, feedbackHaptic } from './parts.jsx';
import { examplesFor } from './IntroCard.jsx';
import { formatInterval, mainRu, translations } from './text.js';

/** Rating buttons data: [{ rating, label, interval }]. */
export function ratingOptions(card, { now = new Date(), retention = 0.9 } = {}) {
  let days = {};
  try { days = previewIntervals(card ?? null, now, { retention }); } catch { days = {}; }
  return [1, 2, 3, 4].map((r) => ({ rating: r, label: RATINGS[r], interval: days[r] != null ? formatInterval(days[r]) : '' }));
}

/**
 * Props:
 *   item, details, direction: 'en-ru' | 'ru-en'
 *   card: stored FSRS card of the item (or null) — for the interval preview
 *   onAnswer({ rating, correct, ms }) then onNext() when a rating is picked
 *   onDetails?: () => void
 *   now?: Date (tests)
 * Keys: Space (or Enter) flips, 1–4 rate once the back is shown.
 */
export function FlashCard({ autoplay = true, item, details, direction = 'en-ru', card = null, onAnswer, onNext, onDetails, now, allowSkip = false }) {
  const [flipped, setFlipped] = useState(false);
  const frame = useRef(null);
  const elapsed = useStepClock(item?.key);
  useStepFocus(frame, item?.key);
  const ruFirst = direction === 'ru-en';
  const retention = settings.value.retention;
  const options = useMemo(() => ratingOptions(card, { now: now ?? new Date(), retention }), [item?.key, card, retention]);
  const sayWord = () => play({ id: item.collection === 'custom' ? null : item.id, text: item.en, clip: item.audio });

  const flip = () => {
    const next = !flipped;
    setFlipped(next);
    if (next && ruFirst && autoplay && settings.peek().autoplay) sayWord();
  };
  const rate = (rating) => {
    if (!flipped) return;
    feedbackHaptic(rating > 1);
    onAnswer?.({ rating, correct: rating > 1, ms: elapsed() });
    onNext?.();
  };
  const skip = () => {
    if (!allowSkip) return false;
    onAnswer?.({ skipped: true });
    onNext?.();
  };
  useHotkeys({
    ArrowRight: skip,
    Space: flip,
    Enter: () => { if (!flipped) flip(); else return false; },
    1: () => rate(1),
    2: () => rate(2),
    3: () => rate(3),
    4: () => rate(4),
  });

  const variants = useMemo(()=>translations(item,details,4,Math.random),[item.key,details]);
  const examples = examplesFor(item, details, 1);
  // Controls are rendered only on the visible face: the hidden face is aria-hidden and must
  // not keep focusable buttons.
  const enFace = (visible) => (
    <div class="flash-face">
      <ItemMeta item={item} />
      <div class="ex-card__word">
        <Headword item={item} />
        {visible && <WordAudio item={item} size="m" />}
      </div>
      <Ipa item={item} details={details} />
    </div>
  );
  const ruFace = (
    <div class="flash-face">
      {ruFirst && <ItemMeta item={item} />}
      <FitText class="flash-face__ru" text={variants[0] || mainRu(item.ru)} />
      {variants.length > 1 && <p class="ex-card__more">{variants.slice(1).join('; ')}</p>}
    </div>
  );
  const back = (
    <div class="flash-face">
      {ruFirst ? enFace(flipped) : ruFace}
      {examples.map((e) => (
        <div key={e.en} class="flash-face__example">
          <div class="ex-examples__row">
            <p class="example" lang="en">{e.en}</p>
            {flipped && <AudioButton kind="sentence" text={e.en} size="s" />}
          </div>
          {e.ru && <p class="ex-examples__ru">{e.ru}</p>}
        </div>
      ))}
    </div>
  );

  return (
    <ExerciseFrame
      frameRef={frame}
      label="Карточка"
      class="ex--card"
      actions={
        flipped ? (
          <div class="ex-rate" role="group" aria-label="Насколько легко было вспомнить"
            onKeyDown={e => {
              // Space normally clicks a focused button on keyup. Never let it submit a rating.
              if (e.key !== ' ') return;
              e.preventDefault();
              if (!e.repeat) { frame.current?.focus({preventScroll:true}); flip(); }
            }}>
            {options.map((o) => (
              <button key={o.rating} type="button" aria-keyshortcuts={String(o.rating)} class={cx('ex-rate__btn', `ex-rate__btn--${o.rating}`)} onClick={() => rate(o.rating)}>
                <span class="ex-rate__label"><Kbd class="ex-rate__key">{o.rating}</Kbd> {o.label}</span>
                {o.interval && <span class="ex-rate__interval">{o.interval}</span>}
              </button>
            ))}
          </div>
        ) : (
          <button type="button" class="btn btn--primary btn--l btn--block" onClick={flip}>
            <span class="btn__label">{ruFirst ? 'Показать слово' : 'Показать перевод'}</span>
            <Kbd class="btn__kbd">Пробел</Kbd>
          </button>
        )
      }
    >
      <StudyCard
        class="ex-flash"
        flipped={flipped}
        onFlip={flip}
        label={flipped ? 'Перевернуть обратно' : ruFirst ? 'Перевернуть: показать английское слово' : 'Перевернуть: показать перевод'}
        front={ruFirst ? ruFace : enFace(!flipped)}
        back={back}
      />
      <div class="ex-flash__below">
        <p class="ex__task" aria-live="polite">{flipped ? 'Оцени себя клавишами 1–4. Пробел только переворачивает карточку.' : ruFirst ? 'Вспомни слово по-английски' : 'Вспомни перевод'}</p>
        {allowSkip && <button type="button" class="ex-link" aria-keyshortcuts="ArrowRight" onClick={skip}>Дальше без оценки <Kbd>→</Kbd></button>}
        {flipped && onDetails && <button type="button" class="ex-link" onClick={onDetails}>Подробнее о слове</button>}
      </div>
    </ExerciseFrame>
  );
}
