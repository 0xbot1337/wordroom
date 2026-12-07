// Placeholder: dictionary search and lists. params.list: favorites | difficult | mine (optional).
import { PlaceholderPage } from '../_placeholder.jsx';

const TITLES = { favorites: 'Избранное', difficult: 'Трудные слова', mine: 'Мои слова' };

export default function Library({ params }) {
  return <PlaceholderPage title={TITLES[params.list] ?? 'Словарь'} lead="Поиск по всем словам A1–C2." />;
}
