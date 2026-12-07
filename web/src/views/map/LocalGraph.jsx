// Placeholder: small neighbourhood graph of one word (used on the word page and the map).
export default function LocalGraph({ id }) {
  return (
    <div class="card card--pad-m" role="img" aria-label={`Связи слова ${id}`}>
      <p class="muted">Связи слова появятся здесь.</p>
    </div>
  );
}
