// Placeholder: a running exercise (session mode). params.mode: cards | quiz | spelling | sentences;
// query.c: collection (words | phrasal | images), query.level / query.list: word set.
import { PlaceholderSession } from '../_placeholder.jsx';

const TITLES = { cards: 'Карточки', quiz: 'Тест', spelling: 'Правописание', sentences: 'Предложения' };

export default function PracticeRun({ params }) {
  return <PlaceholderSession title={TITLES[params.mode] ?? 'Упражнение'} lead="Здесь будет упражнение." />;
}
