// Placeholder: «Фокус» — music player, focus timer, notes.
// variant: 'column' (right column on ≥ 1280 px) | 'sheet' (sheet below 1280 px).
export default function FocusPanel({ variant = 'column' }) {
  return (
    <div class="stack stack--s">
      {variant === 'column' && <h2 class="section__title">Фокус</h2>}
      <p class="muted">Музыка, таймер и заметки появятся здесь.</p>
    </div>
  );
}
