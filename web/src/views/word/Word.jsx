// Placeholder: word page. params.id is the word id ("A1:you").
// variant="sheet" when shown inside the word sheet (shell) — no page wrapper, no h1.
import { PlaceholderPage } from '../_placeholder.jsx';

export default function Word({ params, variant = 'page' }) {
  if (variant === 'sheet') return <p class="word">{params.id}</p>;
  return <PlaceholderPage title="Слово" lead={params.id} />;
}
