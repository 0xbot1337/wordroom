// «Насколько уверен?»: optional, asked between the choice and the key, one press of a digit or a tap.
import { Toggle, cx } from '../../../components/index.js';
import { settings, updateSettings } from '../../../lib/store.js';
import { CONFIDENCE } from './log.js';
import './prep.css';

export const asksConfidence = () => settings.value.examSure === true;

export function ConfidenceToggle() {
  return <Toggle class="exm-address" checked={asksConfidence()} onChange={(on) => updateSettings({ examSure: on })} label="Спрашивать, насколько я уверен" hint="После выбора отметь уверенность цифрой от 1 до 5 или касанием. Уверенные ошибки вернутся раньше." />;
}

/** `digits`: false where a digit goes into the field of the answer. */
export function Confidence({ value = 0, onPick, label = 'Насколько уверен?', digits = true }) {
  return (
    <div class="prep-sure" role="group" aria-label={label}>
      <p class="prep-sure__title">{label}</p>
      <div class="prep-sure__row">
        {CONFIDENCE.map((t, i) => t && (
          <button type="button" key={t} class={cx('prep-sure__b', value === i && 'is-picked')} aria-pressed={value === i} onClick={() => onPick(i)}>{digits && <kbd aria-hidden="true">{i}</kbd>}{t}</button>
        ))}
      </div>
    </div>
  );
}
