// Password input with a «Показать пароль» toggle. Paste and password managers work: no
// onPaste blocking, a real name and autocomplete attribute are passed through.
import { useState } from 'preact/hooks';
import { Eye, EyeOff } from 'lucide-preact';

export function PasswordInput({ autoComplete = 'current-password', class: className, ...rest }) {
  const [shown, setShown] = useState(false);
  const label = shown ? 'Скрыть пароль' : 'Показать пароль';
  return (
    <div class={`acc-password ${className || ''}`}>
      <input
        class="input acc-password__input"
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellcheck={false}
        {...rest}
      />
      <button
        type="button"
        class="icon-btn icon-btn--ghost icon-btn--m acc-password__toggle"
        aria-label={label}
        title={label}
        aria-pressed={shown}
        aria-controls={rest.id}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? <EyeOff class="icon-btn__icon" aria-hidden="true" /> : <Eye class="icon-btn__icon" aria-hidden="true" />}
      </button>
    </div>
  );
}
