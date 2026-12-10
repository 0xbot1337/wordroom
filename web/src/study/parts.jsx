// Building blocks shared by the exercises: frame (card + thumb-zone actions), focus handling,
// answer timer, feedback live region, «Дальше» / «Подробнее», headword block.
import './study.css';
import { useEffect, useRef } from 'preact/hooks';
import { useFitText } from './fit.js';
import { Check, X, BookOpen } from 'lucide-preact';
import { Kbd, LevelChip, Chip, AudioButton, cx } from '../components/index.js';
import { itemPos } from './text.js';
import { haptic } from '../lib/telegram.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 0));
export const cancelRaf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id));

/** Milliseconds since the step was shown: const elapsed = useStepClock(); elapsed() → 5300. */
export function useStepClock(resetKey) {
  const t0 = useRef(now());
  const last = useRef(resetKey);
  if (last.current !== resetKey) {
    last.current = resetKey;
    t0.current = now();
  }
  return () => Math.max(0, Math.round(now() - t0.current));
}

/**
 * Moves focus to the element marked data-step-focus inside `ref` when the step changes
 * (DESIGN.md §9: focus management between steps). Falls back to the frame itself.
 */
export function useStepFocus(ref, key) {
  useEffect(() => {
    const id = raf(() => {
      const root = ref.current;
      if (!root) return;
      const active = document.activeElement;
      // A dialog or sheet on top keeps its focus.
      if (active && active !== document.body && !root.contains(active) && active.closest?.('[role="dialog"], [role="alertdialog"]')) return;
      const target = root.querySelector('[data-step-focus]') || root;
      target.focus?.({ preventScroll: true });
    });
    return () => cancelRaf(id);
  }, [key]);
}

/** Haptic feedback for a result (Telegram only; no-op elsewhere). */
export function feedbackHaptic(correct) {
  haptic(correct ? 'success' : 'error');
}

/**
 * Exercise layout: the card (centred) and the answer controls in the thumb zone.
 *   <ExerciseFrame label="Выбери перевод" actions={…}>…card…</ExerciseFrame>
 */
export function ExerciseFrame({ label, frameRef, children, actions, class: className, ...rest }) {
  return (
    <section ref={frameRef} class={cx('ex', className)} aria-label={label} tabIndex={-1} {...rest}>
      <div class="ex__main">{children}</div>
      {actions && <div class="ex__actions">{actions}</div>}
    </section>
  );
}

/** Short task line under or above the card: «Выбери перевод». */
export function Instruction({ children }) {
  return <p class="ex__task">{children}</p>;
}

/**
 * Result line, announced politely. Always rendered so screen readers pick up the change.
 *   <Feedback result={{ correct: false }} answer="improve" note="…" />
 */
export function Feedback({ result, answer, answerLang = 'en', note, goodText = 'Верно', badText = 'Неверно' }) {
  return (
    <div class="ex-feedback" role="status" aria-live="polite" aria-atomic="true">
      {result && (
        <p class={cx('ex-feedback__line', result.correct ? 'ex-feedback__line--good' : 'ex-feedback__line--bad')}>
          {result.correct ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
          <span>
            {result.correct ? goodText : badText}
            {!result.correct && answer && (
              <>
                {'. Правильно: '}
                <span class="word ex-feedback__answer" lang={answerLang}>{answer}</span>
              </>
            )}
          </span>
        </p>
      )}
      {result && note && <p class="ex-feedback__note">{note}</p>}
    </div>
  );
}

/**
 * «Дальше» (Enter) and «Подробнее». Takes focus when it appears, so Enter continues.
 */
export function NextBar({ onNext, onDetails, label = 'Дальше', focus = true }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!focus) return undefined;
    const id = raf(() => ref.current?.focus({ preventScroll: true }));
    return () => cancelRaf(id);
  }, []);
  return (
    <div class="ex-next">
      {onDetails && (
        <button
          type="button"
          class="btn btn--ghost btn--l ex-next__details"
          onClick={() => {
            // The sheet returns focus to «Дальше», so Enter continues after closing it.
            ref.current?.focus({ preventScroll: true });
            onDetails();
          }}
        >
          <BookOpen class="btn__icon" aria-hidden="true" />
          <span class="btn__label">Подробнее</span>
        </button>
      )}
      <button ref={ref} type="button" class="btn btn--primary btn--l ex-next__go" onClick={onNext}>
        <span class="btn__label">{label}</span>
        <Kbd class="btn__kbd">Enter</Kbd>
      </button>
    </div>
  );
}

/** «брит. /juː/ амер. /ju/» or one transcription when both are the same. */
export function Ipa({ item, details, class: className }) {
  const ipa = details?.ipa ?? (item?.ipa ? { uk: item.ipa, us: item.ipa } : null);
  if (!ipa || (!ipa.uk && !ipa.us)) return null;
  if (!ipa.uk || !ipa.us || ipa.uk === ipa.us) {
    return <p class={cx('ex-ipa', className)}><span class="ipa" lang="en-fonipa">/{ipa.us || ipa.uk}/</span></p>;
  }
  return (
    <p class={cx('ex-ipa', className)}>
      <span class="ex-ipa__item"><span class="ex-ipa__label">брит.</span> <span class="ipa" lang="en-fonipa">/{ipa.uk}/</span></span>
      <span class="ex-ipa__item"><span class="ex-ipa__label">амер.</span> <span class="ipa" lang="en-fonipa">/{ipa.us}/</span></span>
    </p>
  );
}

/** Part of speech + level chip (≈ for estimated levels) or the collection badge. */
export function ItemMeta({ item, class: className }) {
  if (!item) return null;
  const pos = itemPos(item);
  return (
    <div class={cx('ex-meta', className)}>
      {pos && <span class="ex-meta__pos">{pos}</span>}
      {item.level ? <LevelChip level={item.level} lsrc={item.lsrc} size="s" /> : item.tag ? <Chip size="s">{item.tag}</Chip> : null}
    </div>
  );
}

/** Word clip button for an item (neural clip → device voice). */
export function WordAudio({ item, size = 'l', variant = 'soft', label }) {
  if (!item?.en) return null;
  return <AudioButton id={item.collection === 'custom' ? null : item.id} text={item.en} clip={item.audio} size={size} variant={variant} label={label} />;
}

/** Large serif headword. `focus` marks it as the step focus target. */
export function Headword({ item, as: Tag = 'p', focus = false, id }) {
  const ref = useRef(null);
  useFitText(ref, item?.en);
  return (
    <Tag ref={ref} id={id} class={cx('headword ex-headword fit-text', /\s/.test(item?.en ?? '') && 'is-phrase')} lang="en" tabIndex={focus ? -1 : undefined} data-step-focus={focus || undefined}>
      {item?.en}
    </Tag>
  );
}

/** Text shrunk to fit its line (never broken inside a word): Russian prompts and answers. */
export function FitText({ as: Tag = 'p', text, min = 22, lang, class: className, children, ...rest }) {
  const ref = useRef(null);
  useFitText(ref, text, { min });
  return <Tag ref={ref} lang={lang} class={cx('fit-text', className)} {...rest}>{children ?? text}</Tag>;
}
