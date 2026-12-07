// Placeholder: «Упражнения» — choose a mode and a word set.
import { PlaceholderPage } from '../_placeholder.jsx';
import { Card } from '../../components/index.js';

const LINKS = [
  ['cards', 'Карточки'],
  ['quiz', 'Тест'],
  ['spelling', 'Правописание'],
  ['sentences', 'Предложения'],
];

export default function Practice() {
  return (
    <PlaceholderPage title="Упражнения" lead="Выбери упражнение и набор слов.">
      <div class="grid-cards">
        {LINKS.map(([mode, label]) => (
          <Card key={mode} href={`#/practice/${mode}`}>
            <h2 class="section__title">{label}</h2>
          </Card>
        ))}
        <Card href="#/listening">
          <h2 class="section__title">Аудирование</h2>
        </Card>
      </div>
    </PlaceholderPage>
  );
}
