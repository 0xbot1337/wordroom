import { useId, useRef } from 'preact/hooks';
import { Search, X } from 'lucide-preact';
import { cx } from './cx.js';
import { useHotkeys } from '../lib/hotkeys.js';

/**
 * Search input with a clear button. Press "/" anywhere to focus it (hotkey prop).
 *   <SearchField value={q} onInput={setQ} label="Поиск по словарю"
 *     placeholder="Например, opportunity или возможность" />
 * onInput receives the string value. onSubmit(value) on Enter.
 */
export function SearchField({ value = '', onInput, onSubmit, label = 'Поиск', placeholder, hotkey = '/', showLabel = false, autoFocus = false, size = 'm', inputRef, class: className, ...rest }) {
  const own = useRef(null);
  const ref = inputRef ?? own;
  const id = `search-${useId()}`;
  useHotkeys(hotkey ? { [hotkey]: () => { ref.current?.focus(); ref.current?.select(); } } : {}, { enabled: Boolean(hotkey) });
  return (
    <form
      role="search"
      class={cx('search', `search--${size}`, className)}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(value);
      }}
    >
      <label for={id} class={showLabel ? 'field__label' : 'visually-hidden'}>{label}</label>
      <div class="search__box">
        <Search class="search__icon" aria-hidden="true" />
        <input
          ref={ref}
          id={id}
          class="search__input"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="off"
          spellcheck={false}
          placeholder={placeholder}
          value={value}
          autoFocus={autoFocus}
          onInput={(e) => onInput?.(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && value) {
              e.preventDefault();
              e.stopPropagation();
              onInput?.('');
            }
          }}
          {...rest}
        />
        {value && (
          <button
            type="button"
            class="search__clear"
            aria-label="Очистить поиск"
            title="Очистить"
            onClick={() => {
              onInput?.('');
              ref.current?.focus();
            }}
          >
            <X aria-hidden="true" />
          </button>
        )}
      </div>
    </form>
  );
}
