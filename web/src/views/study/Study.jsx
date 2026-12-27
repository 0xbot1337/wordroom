// «Учиться» (/study): the ways to study besides the lesson of the day.
import { HubCards } from '../../components/HubCards.jsx';
import { currentHubs } from '../../shell/Chrome.jsx';

export default function Study() {
  const hub = currentHubs().find((h) => h.id === 'study');
  return (
    <div class="page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Учиться</h1>
          <p class="page-head__lead">Слова на сегодня ждут на странице «Сегодня». Здесь всё остальное.</p>
        </div>
      </header>
      <HubCards items={hub.items} label="Разделы" />
    </div>
  );
}
