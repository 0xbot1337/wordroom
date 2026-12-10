import { cloneElement, isValidElement } from 'preact';
import { useId } from 'preact/hooks';
import { cx } from './cx.js';

export { Select } from './Select.jsx';

/**
 * Form field: visible label + optional hint + inline error, wired with ids.
 *   <Field label="Почта" hint="Мы не рассылаем писем без спроса." error={err}>
 *     <TextInput type="email" autoComplete="email" value={email} onInput={…} />
 *   </Field>
 * The child receives id, aria-describedby, aria-invalid, required.
 * A render function child also works: {(props) => <input {...props} />}.
 */
export function Field({ label, hint, error, children, id: idProp, required = false, optional = false, class: className }) {
  const uid = useId();
  const id = idProp ?? `f-${uid}`;
  const hintId = hint ? `${id}-hint` : undefined;
  // The error container always exists (stable id, empty when there is no error), so screen
  // readers announce a message that appears after submit.
  const errId = `${id}-err`;
  const describedBy = [error ? errId : null, hintId].filter(Boolean).join(' ') || undefined;
  const props = { id, 'aria-describedby': describedBy, 'aria-invalid': error ? 'true' : undefined, required: required || undefined };
  const control = typeof children === 'function' ? children(props) : isValidElement(children) ? cloneElement(children, props) : children;
  return (
    <div class={cx('field', error && 'field--error', className)}>
      <label class="field__label" for={id}>
        {label}
        {optional && <span class="field__optional"> (необязательно)</span>}
      </label>
      {control}
      {hint && <p id={hintId} class="field__hint">{hint}</p>}
      <p id={errId} class="field__error" aria-live="polite">{error || ''}</p>
    </div>
  );
}

/** Text input styled with tokens. Pass the usual input props (type, autoComplete, value, onInput…). */
export function TextInput({ class: className, size = 'm', ...rest }) {
  return <input class={cx('input', `input--${size}`, className)} {...rest} />;
}

/** Multi-line text input. */
export function Textarea({ class: className, rows = 4, ...rest }) {
  return <textarea class={cx('input', 'input--area', className)} rows={rows} {...rest} />;
}

/**
 * Switch: <Toggle checked={on} onChange={setOn} label="Автоматически озвучивать слова" hint="…" />
 */
export function Toggle({ checked = false, onChange, label, hint, disabled = false, class: className }) {
  const uid = useId();
  const hintId = hint ? `tg-${uid}-h` : undefined;
  return (
    <div class={cx('toggle', disabled && 'is-disabled', className)}>
      <button
        type="button"
        role="switch"
        id={`tg-${uid}`}
        aria-checked={checked}
        aria-describedby={hintId}
        disabled={disabled}
        class="toggle__control"
        onClick={() => onChange?.(!checked)}
      >
        <span class="toggle__track" aria-hidden="true">
          <span class="toggle__thumb" />
        </span>
        <span class="toggle__label">{label}</span>
      </button>
      {hint && <p id={hintId} class="toggle__hint">{hint}</p>}
    </div>
  );
}
