// Size of the letters and space between the lines for long texts; one setting for all texts of the site.
import { ALargeSmall } from 'lucide-preact';
import { settings, updateSettings } from '../lib/store.js';

export const READER = { size: 18, line: 1.65 };
const clamp = (v, min, max, base) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : base);
export const readerSize = (r) => ({ size: clamp(r?.size, 14, 32, READER.size), line: clamp(r?.line, 1.3, 2.4, READER.line) });
/** For the element around the text, with the class «sized». Nothing until the learner has moved a slider. */
export const sizeStyle = (r) => { if (!r) return undefined; const { size, line } = readerSize(r); return { '--read-size': `${size / 16}rem`, '--read-line': line }; };

export function TextSize() {
  const r = readerSize(settings.value.reader);
  const save = (patch) => updateSettings({ reader: { ...r, ...patch } });
  return (
    <details class="text-size">
      <summary><ALargeSmall aria-hidden="true" /> Размер текста</summary>
      <label>Шрифт: {r.size}<input type="range" min="14" max="32" step="1" value={r.size} onInput={(e) => save({ size: Number(e.currentTarget.value) })} /></label>
      <label>Между строками: {String(r.line).replace('.', ',')}<input type="range" min="1.3" max="2.4" step="0.05" value={r.line} onInput={(e) => save({ line: Number(e.currentTarget.value) })} /></label>
      {settings.value.reader && <button type="button" class="ex-link" onClick={() => updateSettings({ reader: null })}>Как было</button>}
    </details>
  );
}
