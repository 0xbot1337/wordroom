// Placeholder: picture decks. params.deck: a deck id (optional).
import { PlaceholderPage } from '../_placeholder.jsx';

export default function Images({ params }) {
  return <PlaceholderPage title="С картинок" lead={params.deck ? `Колода: ${params.deck}` : 'Слова с фотографиями.'} />;
}
