// «− 10 +» with a number that can be typed: words a day, reviews a day.
import { useId, useRef, useState } from 'preact/hooks';
import { Minus, Plus } from 'lucide-preact';
import './count-stepper.css';

/** `steps`: the values the buttons go through. `all`: the value that means «no limit» and is shown as «Все». */
export function CountStepper({ label, hint, value, onChange, steps, max = steps.at(-1), all = null, feature }) {
  const id = useId();
  const [draft, setDraft] = useState(null);
  const typed = useRef(false);
  const isAll = all != null && value >= all;
  const down = steps.filter((n) => n < value).at(-1);
  const up = steps.find((n) => n > value);
  const commit = () => {
    if (draft === null) return;
    const n = Math.min(all ?? max, Math.max(steps[0], Math.round(Number(draft))));
    setDraft(null);
    // Nothing is saved for a look into the field: the settings of another device could be newer.
    if (typed.current && draft.trim() !== '' && Number.isFinite(n) && n !== value) onChange(n);
  };
  return (
    <div class="count" data-feature={feature}>
      <label class="count__label" for={id}>{label}</label>
      <div class="count__box">
        <button type="button" class="count__btn" aria-label={`${label}: меньше`} aria-disabled={down == null} onClick={() => down != null && onChange(down)}><Minus aria-hidden="true" /></button>
        <input
          id={id}
          class="count__input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={hint ? `${id}-h` : undefined}
          value={draft ?? (isAll ? 'Все' : String(value))}
          onFocus={(e) => { typed.current = false; setDraft(isAll ? '' : String(value)); const el = e.currentTarget; setTimeout(() => el.select?.(), 0); }}
          onInput={(e) => { typed.current = true; setDraft(e.currentTarget.value.replace(/\D/g, '').slice(0, 4)); }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
            else if (e.key === 'ArrowUp' && up != null) { e.preventDefault(); setDraft(null); onChange(up); }
            else if (e.key === 'ArrowDown' && down != null) { e.preventDefault(); setDraft(null); onChange(down); }
          }}
        />
        <button type="button" class="count__btn" aria-label={`${label}: больше`} aria-disabled={up == null} onClick={() => up != null && onChange(up)}><Plus aria-hidden="true" /></button>
      </div>
      {hint && <p class="count__hint" id={`${id}-h`}>{hint}</p>}
    </div>
  );
}
