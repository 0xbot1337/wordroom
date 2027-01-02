// A small picture of the site in a given look: the attributes of the look set the real tokens inside it.
import { Check } from 'lucide-preact';
import { settings, updateSettings } from '../../lib/store.js';
import { resolvedTheme } from '../../lib/theme.js';
import { PRESETS, lookOf, ownMode, presetOn, withPreset } from '../../lib/looks.js';
import './look.css';

export function LookPreview({ look, theme }) {
  return (
    <span class={`look-pre look-pre--${look.layout}`} data-theme={theme} data-style={look.style} data-color={look.color} aria-hidden="true">
      <span class="look-pre__menu"><i /><i class="is-on" /><i /><i /></span>
      {look.style === 'v2' ? (
        // The home page of «Wordroom 2.0»: the plan, the notes and the pictures of the sections.
        <span class="look-pre__page look-pre__page--v2">
          <span class="look-pre__plan"><i /><em /></span><span class="look-pre__plan"><i /></span>
          <b /><b /><b /><b />
        </span>
      ) : (
        <span class="look-pre__page">
          <b class="look-pre__title">Aa</b>
          <span class="look-pre__card"><i /><i class="is-short" /><em /></span>
        </span>
      )}
    </span>
  );
}

/** Buttons with ready-made combinations. */
export function PresetPicker({ presets = PRESETS }) {
  const s = settings.value;
  const look = lookOf(s);
  return (
    <div class="look-presets" role="group" aria-label="Готовые варианты">
      {presets.map((p) => {
        const on = presetOn(p, look);
        return (
          <button key={p.id} type="button" class="look-preset" aria-pressed={on} onClick={() => updateSettings(withPreset(s, p))}>
            <LookPreview look={p} theme={p.theme ?? resolvedTheme(ownMode(s))} />
            <span class="look-preset__name">{p.label}{on && <Check aria-hidden="true" />}</span>
          </button>
        );
      })}
    </div>
  );
}
