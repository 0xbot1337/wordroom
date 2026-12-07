// Placeholder: «Сегодня» — daily plan (reviews due + new words), streak, quick links.
import { PlaceholderPage } from '../_placeholder.jsx';
import { Button } from '../../components/index.js';

export default function Today() {
  return (
    <PlaceholderPage title="Сегодня" lead="План на день: повторения и новые слова.">
      <div class="row">
        <Button href="#/learn" variant="primary">Начать занятие</Button>
        <Button href="#/review" variant="secondary">Повторить</Button>
      </div>
    </PlaceholderPage>
  );
}
