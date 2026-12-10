// Shared study building blocks (DESIGN.md §5 session mode, §6 StudyCard / OptionButton /
// TextAnswer / LevelPicker). Views compose them; behaviour (what is correct, what comes next)
// stays in the view and lib/session.js.
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { X, Check, CornerDownLeft } from 'lucide-preact';
import { cx } from './cx.js';
import { ProgressBar } from './Progress.jsx';
import { Kbd } from './Kbd.jsx';
import { diffChars } from '../lib/normalize.js';
import { LEVELS, LEVEL_NAMES } from '../lib/labels.js';

/**
 * Thin session top bar: Close (X), progress bar, counter.
 *   <SessionBar done={7} total={22} onClose={askToLeave} label="Прогресс занятия" />
 */
export function SessionBar({ done = 0, total = 0, onClose, closeLabel = 'Закончить занятие', label = 'Прогресс занятия', children }) {
  return (
    <div class="session__bar">
      <button type="button" class="icon-btn icon-btn--ghost icon-btn--m" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
        <X class="icon-btn__icon" aria-hidden="true" />
      </button>
      <ProgressBar class="session__progress" size="s" value={done} max={Math.max(total, 1)} label={label} valueText={`${done} из ${total}`} />
      <span class="session__counter" aria-hidden="true">{done}/{total}</span>
      {children}
    </div>
  );
}

/**
 * Answer option with a 1–4 key hint.
 *   state: 'idle' | 'selected' | 'correct' | 'wrong' | 'disabled'
 */
export function OptionButton({ index, state = 'idle', onClick, children, lang, class: className }) {
  const done = state === 'correct' || state === 'wrong' || state === 'disabled';
  return (
    <button
      type="button"
      class={cx('option', `option--${state}`, className)}
      onClick={done ? undefined : onClick}
      aria-disabled={done || undefined}
      lang={lang}
    >
      {index != null && <Kbd class="option__key">{index + 1}</Kbd>}
      <span class="option__text">{children}</span>
      {state === 'correct' && <Check class="option__mark" aria-label="Верно" />}
      {state === 'wrong' && <X class="option__mark" aria-label="Неверно" />}
    </button>
  );
}

/**
 * Typed answer: input + «Проверить». After checking it shows the result and, on a mistake,
 * a character diff against the expected answer.
 *   <TextAnswer expected="improve" check={(v) => matchAnswer(v, word.en, word.variants)}
 *     onResult={({ correct, value }) => …} lang="en" placeholder="Напиши по-английски" />
 * Enter checks; after a result, Enter is handled by the view (Дальше).
 */
export function TextAnswer({ expected, check, onResult, lang = 'en', label = 'Твой ответ', placeholder = 'Напиши ответ', disabled = false, autoFocus = true, hintSlot }) {
  const inputId = `ta-${useId()}`;
  const [value, setValue] = useState('');
  const [result, setResult] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    setValue('');
    setResult(null);
    if (autoFocus) requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }));
  }, [expected]);
  const submit = (e) => {
    e?.preventDefault();
    if (result || !value.trim()) return;
    const correct = Boolean(check(value));
    const r = { correct, value };
    setResult(r);
    onResult?.(r);
  };
  return (
    <form class={cx('text-answer', result && (result.correct ? 'is-correct' : 'is-wrong'))} onSubmit={submit}>
      <label class="visually-hidden" for={inputId}>{label}</label>
      <div class="text-answer__row">
        <input
          ref={ref}
          id={inputId}
          class="input input--l text-answer__input"
          lang={lang}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellcheck={false}
          enterKeyHint="done"
          readOnly={Boolean(result)}
          disabled={disabled}
          aria-invalid={result && !result.correct ? 'true' : undefined}
          onInput={(e) => setValue(e.currentTarget.value)}
        />
        {!result && (
          <button type="submit" class="btn btn--primary btn--l" disabled={disabled || !value.trim()}>
            <span class="btn__label">Проверить</span>
            <CornerDownLeft class="btn__icon btn__icon--hint" aria-hidden="true" />
          </button>
        )}
      </div>
      {hintSlot}
      <div aria-live="polite">
        {result && result.correct && (
          <p class="text-answer__verdict text-answer__verdict--good">
            <Check aria-hidden="true" /> Верно
          </p>
        )}
        {result && !result.correct && (
          <div class="text-answer__verdict text-answer__verdict--bad">
            <p>
              <X aria-hidden="true" /> Правильно: <span class="word" lang={lang}>{expected}</span>
            </p>
            <p class="text-answer__diff" aria-label={`Ты написал: ${result.value}`}>
              {diffChars(result.value, expected).map((part, i) => (
                <span key={i} class={`diff diff--${part.type}`}>{part.text}</span>
              ))}
            </p>
          </div>
        )}
      </div>
    </form>
  );
}

/** Things inside a clickable card that do their own job (audio, links, «Показать перевод», glossary words). */
export const CARD_CONTROL = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"]), [data-card-control]';

/** True when an event started on a control inside a card face, not on the card surface itself. */
export function fromCardControl(e) {
  const t = e?.target;
  if (!t || typeof t.closest !== 'function') return false;
  const face = t.closest('.study-card__face');
  const control = t.closest(CARD_CONTROL);
  return Boolean(face && control && face.contains(control));
}

// Space / Enter on a control inside a face (the audio button, a glossary word) must only work that
// control: the document-level hotkeys (Space flips the card) never see it.
const keepKeysInside = (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && fromCardControl(e)) e.stopPropagation();
};

/**
 * Flip card for flashcards. `flipped` is controlled by the view (Space flips).
 *   <StudyCard flipped={f} onFlip={() => setF(!f)} front={…} back={…} label="Карточка: нажми, чтобы перевернуть" />
 * A click or tap anywhere on the card flips it, except on controls inside a face (the audio
 * button, links, buttons): those only do their own job. The hit button (behind the faces) is the
 * keyboard / screen reader way to flip; its focus ring shows around the card. The hidden face is
 * inert, so its controls can be neither clicked nor focused.
 */
export function StudyCard({ flipped = false, onFlip, front, back, label = 'Перевернуть карточку', class: className }) {
  const onClick = (e) => {
    if (fromCardControl(e)) return;
    onFlip?.();
  };
  return (
    <div class={cx('study-card', flipped && 'is-flipped', className)} onClick={onClick}>
      <button type="button" class="study-card__hit" aria-label={label} aria-pressed={flipped} />
      <div class="study-card__inner">
        <div class="study-card__face study-card__face--front" aria-hidden={flipped} inert={flipped} onKeyDown={keepKeysInside}>{front}</div>
        <div class="study-card__face study-card__face--back" aria-hidden={!flipped} inert={!flipped} onKeyDown={keepKeysInside}>{back}</div>
      </div>
    </div>
  );
}

/**
 * Level choice A1–C2 with names.
 *   <LevelPicker value={settings.level} onChange={(l) => updateSettings({ level: l })} />
 */
export function LevelPicker({ value, onChange, levels = LEVELS, names = LEVEL_NAMES, label = 'Уровень', class: className }) {
  // Radiogroup pattern (like Segmented): one tab stop, arrows move and select, wrapping.
  const ref = useRef(null);
  const hasChecked = levels.includes(value);
  const move = (delta) => {
    if (!levels.length) return;
    const i = levels.indexOf(value);
    const next = levels[((i < 0 ? (delta > 0 ? -1 : 0) : i) + delta + levels.length) % levels.length];
    onChange?.(next);
    requestAnimationFrame(() => ref.current?.querySelector(`[data-value="${next}"]`)?.focus());
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} class={cx('level-picker', className)} onKeyDown={onKeyDown}>
      {levels.map((l, i) => {
        const checked = l === value;
        return (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (!hasChecked && i === 0) ? 0 : -1}
            data-value={l}
            class={cx('level-picker__item', checked && 'is-checked')}
            style={{ '--chip-level': `var(--level-${l.toLowerCase()})` }}
            onClick={() => onChange?.(l)}
          >
            <span class="level-picker__code">{l}</span>
            <span class="level-picker__name">{names[l]}</span>
          </button>
        );
      })}
    </div>
  );
}
