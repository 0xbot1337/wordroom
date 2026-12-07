// Placeholder: daily session. /learn = new words, /review = reviews only (route.name tells which).
import { PlaceholderSession } from '../_placeholder.jsx';

export default function Learn({ route }) {
  const review = route?.name === 'review';
  return (
    <PlaceholderSession
      title={review ? 'Повторение' : 'Новые слова'}
      lead={review ? 'Здесь будут слова, которые пора повторить.' : 'Здесь будет занятие с новыми словами.'}
    />
  );
}
