// «Мои слова»: the newest words of every list, with a way to the whole list in the dictionary.
import { ArrowRight, Plus } from 'lucide-preact';
import { Button, Card, EmptyState } from '../../components/index.js';
import { WORD_FORMS, countLabel } from '../../lib/labels.js';
import { german, progress, settings } from '../../lib/store.js';
import { wordCounts, wordLists } from './summary.js';
import { WordList } from './WordList.jsx';

const LISTS = [
  { id: 'added', title: 'Недавно начатые', href: '#/library?sort=recent', empty: 'Здесь появятся слова из твоих занятий.' },
  { id: 'learned', title: 'Выученные', href: '#/library?st=known', empty: 'Отметь слово «Знаю», и оно появится здесь.' },
  { id: 'hard', title: 'Трудные', href: '#/library/difficult', empty: 'Сюда попадают слова, которые часто забываются или отмечены как трудные.' },
  { id: 'fav', title: 'Избранное', href: '#/library/favorites', empty: 'Нажми звёздочку у слова в словаре, чтобы сохранить его сюда.' },
  { id: 'own', title: 'Свои слова', href: '#/library/mine', empty: 'Добавь слово, которого нет в словаре или которое встретилось тебе в тексте.' },
];

function List({ list, title, href, empty, add }) {
  return (
    <Card padding="l" class="cab-card">
      <div class="cab-card__head">
        <h2 class="cab-card__title">{title}</h2>
        {list.total > 0 && <span class="muted tabular">{countLabel(list.total, WORD_FORMS)}</span>}
      </div>
      {list.total ? <WordList keys={list.keys} /> : <p class="muted">{empty}</p>}
      {(list.total > 0 || add) && (
        <div class="row cab-card__foot">
          {list.total > 0 && <Button variant="secondary" href={href} iconRight={ArrowRight} aria-label={`${title}: весь список`}>Весь список</Button>}
          {add && <Button variant={list.total ? 'ghost' : 'secondary'} icon={Plus} href="#/library?add=1">Добавить слово</Button>}
        </div>
      )}
    </Card>
  );
}

function GermanWords() {
  const n = wordCounts(german.value);
  return (
    <EmptyState title="Немецкие слова живут в немецком словаре" action={<Button href="#/de/dictionary">Открыть немецкий словарь</Button>}
      text={`Знаю: ${countLabel(n.known, WORD_FORMS)}. В работе: ${countLabel(n.learning, WORD_FORMS)}. Там же избранное и заметки.`} />
  );
}

export function MyWords() {
  const lists = wordLists(progress.value);
  const isGerman = settings.value.course === 'de';
  const any = LISTS.some((l) => lists[l.id].total);
  return (
    <>
      {isGerman && <GermanWords />}
      {(!isGerman || any) && (
        <div class="cab-grid">
          {LISTS.map((l) => <List key={l.id} {...l} list={lists[l.id]} add={l.id === 'own'} />)}
        </div>
      )}
    </>
  );
}
