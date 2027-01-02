// «Оформление» (/settings/look): ready-made looks, then every part of the look on its own. Changes apply at once.
import { useId } from 'preact/hooks';
import { Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-preact';
import { Button, Card, Segmented } from '../../components/index.js';
import { settings, updateSettings } from '../../lib/store.js';
import { resolvedTheme } from '../../lib/theme.js';
import { STYLES, COLORS, LAYOUTS, SIZES, WIDTHS, MOTIONS, DEFAULT_LOOK, lookOf, modeOf } from '../../lib/looks.js';
import { isTelegram } from '../../lib/telegram.js';
import { LookPreview, PresetPicker } from './LookPreview.jsx';

const MODES = [
  { value: 'system', label: 'Авто', hint: 'Как в системе', icon: Monitor },
  { value: 'light', label: 'Светлая', icon: Sun },
  { value: 'dark', label: 'Тёмная', icon: Moon },
];
const optionsOf = (map) => Object.entries(map).map(([value, o]) => ({ value, label: o.label }));

function Part({ title, feature, children }) {
  const id = useId();
  return (
    <section class="look-part" aria-labelledby={`look-${id}`} data-feature={feature}>
      <h2 id={`look-${id}`} class="look-part__title">{title}</h2>
      {children}
    </section>
  );
}

export default function Look() {
  const s = settings.value;
  const look = lookOf(s);
  const theme = resolvedTheme(modeOf(s));
  const set = (patch) => updateSettings({ look: { ...look, ...(s.look?.ownTheme && { ownTheme: s.look.ownTheme }), ...patch } });
  return (
    <div class="page look-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Оформление</h1>
          <p class="page-head__lead">Возьми готовый вариант или собери свой: стиль, цвет и меню сочетаются как угодно.</p>
        </div>
      </header>

      <Part title="Готовые варианты" feature="look-presets"><PresetPicker /></Part>

      <Part title="Тема" feature="look-theme">
        <Segmented label="Тема" options={MODES} value={modeOf(s)} onChange={(mode) => updateSettings({ theme: mode, look })} />
        {isTelegram.value && <p class="muted">В Telegram обычный вид «Кабинет» берёт цвета из самого Telegram.</p>}
      </Part>

      <Part title="Стиль" feature="look-style">
        <div class="look-styles" role="group" aria-label="Стиль">
          {Object.entries(STYLES).map(([id, st]) => (
            <button key={id} type="button" class="look-style" aria-pressed={look.style === id} onClick={() => set({ style: id })}>
              <LookPreview look={{ ...look, style: id }} theme={theme} />
              <span class="look-style__text"><strong>{st.label}{look.style === id && <Check aria-hidden="true" />}</strong><span class="muted">{st.text}</span></span>
            </button>
          ))}
        </div>
      </Part>

      <Part title="Цвет" feature="look-color">
        <div class="look-colors" role="group" aria-label="Цвет">
          {Object.entries(COLORS).map(([id, c]) => (
            <button key={id} type="button" class="look-color" data-color={id} data-theme={theme} aria-pressed={look.color === id} onClick={() => set({ color: id })}>
              <span class="look-color__dot" aria-hidden="true">{look.color === id && <Check />}</span>
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      </Part>

      <Part title="Меню" feature="look-layout">
        <div class="look-layouts" role="group" aria-label="Расположение меню">
          {Object.entries(LAYOUTS).map(([id, l]) => (
            <button key={id} type="button" class="look-layout" aria-pressed={look.layout === id} onClick={() => set({ layout: id })}>
              <LookPreview look={{ ...look, layout: id }} theme={theme} />
              <strong>{l.label}{look.layout === id && <Check aria-hidden="true" />}</strong>
              <span class="muted">{l.text}</span>
            </button>
          ))}
        </div>
        <p class="muted look-part__note">На телефоне меню всегда внизу: обычной полосой или, с «Доком», плавающей панелью. «Шапка 2.0» остаётся над страницей и там.</p>
      </Part>

      <Part title="Размер и движение" feature="look-size">
        <Card padding="l" class="look-more">
          <div class="field"><span class="field__label">Текст</span><Segmented label="Размер текста" options={optionsOf(SIZES)} value={look.size} onChange={(size) => set({ size })} /></div>
          <div class="field look-more__width"><span class="field__label">Ширина страницы</span><Segmented label="Ширина страницы" options={optionsOf(WIDTHS)} value={look.width} onChange={(width) => set({ width })} /></div>
          <div class="field"><span class="field__label">Анимация</span><Segmented label="Анимация" options={optionsOf(MOTIONS)} value={look.motion} onChange={(motion) => set({ motion })} /></div>
        </Card>
      </Part>

      <div class="row"><Button variant="ghost" icon={RotateCcw} onClick={() => updateSettings({ theme: 'system', look: { ...DEFAULT_LOOK } })}>Вернуть обычный вид</Button></div>
    </div>
  );
}
